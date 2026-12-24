// Данные по темам HR-аналитики для консультанта (функция get_hr_data). Считает код, а не модель: каждая тема это
// набор готовых показателей по подразделениям и по компании, числа уже записаны по-русски (как на дашборде).
// Основа: сотрудники, их демо-данные (worker/seed/demo.ts), срезы по месяцам и таблицы опросов, воронки и рынка.
import {
  addMonths,
  averageHeadcount,
  headcountOn,
  isEmployedOn,
  monthEnd,
  monthStart,
  periodMonths,
  voluntaryTurnover,
} from '../shared/metrics.ts'
import { GRADES, MIN_WAGE, type Employee, type OrgUnit, type Snapshot } from '../shared/types.ts'
import { formatDecimal, formatMoney, formatNumber, formatPercent, formatRatio } from '../src/format.ts'
import type { Db } from './db.ts'
import { BENEFITS, FUNNEL_STAGES, type EmployeeExtra, type FunnelRow, type UnitQuarter } from './seed/demo.ts'
import { ensureSeeded } from './seed/index.ts'

export const HR_DATA_TOPICS = [
  'structure',
  'turnover',
  'pay',
  'budget',
  'hiring',
  'onboarding',
  'engagement',
  'absence',
  'learning',
  'diversity',
  'productivity',
  'benefits',
  'critical_roles',
  'grades',
  'last_year',
] as const
export type HrTopicId = (typeof HR_DATA_TOPICS)[number]

export interface Person extends Employee {
  unit: string
  x: EmployeeExtra
}

export interface HrContext {
  units: OrgUnit[]
  people: Person[]
  snapshots: Snapshot[]
  quarters: UnitQuarter[]
  funnel: FunnelRow[]
  market: Map<string, number>
  lastMonth: string
  months: string[]
  /** Первый день периода (12 месяцев) и дата, на которую считаются работающие. */
  from: string
  asOf: string
}

/** Загружает всё нужное одним пакетом. null, если данных нет. */
export async function loadHrContext(db: Db): Promise<HrContext | null> {
  await ensureSeeded(db)
  const [units, employees, extras, snapshots, quarters, funnel, market] = (await db.batch([
    db.prepare('SELECT id, name FROM org_units ORDER BY id'),
    db.prepare('SELECT * FROM employees ORDER BY employee_no'),
    db.prepare('SELECT * FROM employee_extras'),
    db.prepare('SELECT * FROM monthly_snapshots ORDER BY month, unit_id'),
    db.prepare('SELECT * FROM unit_quarters ORDER BY unit_id, quarter'),
    db.prepare('SELECT * FROM hiring_funnel ORDER BY unit_id, position'),
    db.prepare('SELECT grade, market_mid FROM market_pay'),
  ])) as { results: unknown[] }[]

  const unitRows = units.results as OrgUnit[]
  const snapshotRows = snapshots.results as Snapshot[]
  const lastMonth = snapshotRows.reduce((max, row) => (row.month > max ? row.month : max), '')
  if (unitRows.length === 0 || !lastMonth) return null

  const nameById = new Map(unitRows.map((unit) => [unit.id, unit.name]))
  const extraByNo = new Map((extras.results as EmployeeExtra[]).map((row) => [row.employee_no, row]))
  const people = (employees.results as Employee[]).flatMap((employee): Person[] => {
    const x = extraByNo.get(employee.employee_no)
    return x ? [{ ...employee, unit: nameById.get(employee.unit_id) ?? '', x }] : []
  })

  const months = periodMonths(lastMonth, 12)
  return {
    units: unitRows,
    people,
    snapshots: snapshotRows,
    quarters: quarters.results as UnitQuarter[],
    funnel: funnel.results as FunnelRow[],
    market: new Map((market.results as { grade: string; market_mid: number }[]).map((row) => [row.grade, row.market_mid])),
    lastMonth,
    months,
    from: monthStart(months[0]),
    asOf: monthEnd(lastMonth),
  }
}

// --- Мелкие помощники.
const round = (value: number | null, digits = 0) => (value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits)
const sum = (values: number[]) => values.reduce((total, value) => total + value, 0)
const avg = (values: number[]) => (values.length > 0 ? sum(values) / values.length : null)
const share = (part: number, whole: number) => (whole > 0 ? (part / whole) * 100 : null)
const days = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000
const tenureYears = (person: Person, asOf: string) => days(person.hire_date, person.term_date ?? asOf) / 365.25
const countLabel = (count: number, whole: number) => ({ count: formatNumber(count), share: formatPercent(share(count, whole)) })

const active = (people: Person[], c: HrContext) => people.filter((person) => isEmployedOn(person, c.asOf))
const leaversOf = (people: Person[], c: HrContext) =>
  people.filter((person) => person.term_date !== null && person.term_date >= c.from && person.term_date <= c.asOf)
const hiredOf = (people: Person[], c: HrContext) => people.filter((person) => person.hire_date >= c.from && person.hire_date <= c.asOf)
/** Работали хотя бы день за период: от них считаем доли ушедших. */
const workedInPeriod = (people: Person[], c: HrContext) =>
  people.filter((person) => person.hire_date <= c.asOf && (person.term_date === null || person.term_date >= c.from))

const averageHeadcountOf = (people: Person[], c: HrContext) =>
  averageHeadcount(c.months.map((month) => headcountOn(people, monthEnd(month))))

const isLeader = (person: Person) => person.grade === 'G4' || person.grade === 'G5'

function pearson(xs: number[], ys: number[]) {
  const n = xs.length
  if (n < 3) return null
  const mx = sum(xs) / n
  const my = sum(ys) / n
  let numerator = 0
  let dx = 0
  let dy = 0
  for (let i = 0; i < n; i += 1) {
    numerator += (xs[i] - mx) * (ys[i] - my)
    dx += (xs[i] - mx) ** 2
    dy += (ys[i] - my) ** 2
  }
  return dx > 0 && dy > 0 ? numerator / Math.sqrt(dx * dy) : null
}

/** Во сколько стоит заменить одного ушедшего: средняя стоимость найма и два месячных оклада на адаптацию. */
export function replacementCost(people: Person[], c: HrContext) {
  const hireCost = avg(people.map((person) => person.x.hire_cost))
  const salary = avg(active(people, c).map((person) => person.salary))
  return hireCost === null || salary === null ? null : hireCost + 2 * salary
}

/** Добровольные уходы за период и их стоимость в год. */
export function turnoverCost(people: Person[], c: HrContext) {
  const voluntary = leaversOf(people, c).filter((person) => person.term_type === 'voluntary').length
  const perLeaver = replacementCost(people, c)
  return { voluntary, perLeaver, total: perLeaver === null ? null : voluntary * perLeaver }
}

// --- Темы. Каждая получает людей одного подразделения (или всей компании) и возвращает готовые строки.
type TopicFn = (people: Person[], c: HrContext) => Record<string, unknown>

const structure: TopicFn = (people, c) => {
  const now = active(people, c)
  const leaders = now.filter(isLeader)
  const before = headcountOn(people, monthEnd(addMonths(c.months[0], -1)))
  const tenures = now.map((person) => tenureYears(person, c.asOf))
  return {
    headcount: formatNumber(now.length),
    headcount_year_ago: formatNumber(before),
    headcount_change_12m: formatNumber(now.length - before),
    hired_12m: formatNumber(hiredOf(people, c).length),
    left_12m: formatNumber(leaversOf(people, c).length),
    by_grade: GRADES.map((grade) => {
      const count = now.filter((person) => person.grade === grade).length
      return { grade, ...countLabel(count, now.length) }
    }),
    average_tenure_years: formatDecimal(round(avg(tenures), 1)),
    leaders_g4_g5: formatNumber(leaders.length),
    employees_per_leader: formatDecimal(round(leaders.length > 0 ? (now.length - leaders.length) / leaders.length : null, 1)),
  }
}

/** Оклады по грейдам: чтобы сравнить одинаковые грейды между подразделениями. */
const grades: TopicFn = (people, c) => {
  const now = active(people, c)
  const view = (own: Person[]) => ({
    headcount: formatNumber(own.length),
    average_salary: formatMoney(round(avg(own.map((person) => person.salary)))),
    compa_ratio: formatRatio(avg(own.map((person) => person.salary / person.salary_mid))),
  })
  return { ...view(now), by_grade: GRADES.map((grade) => ({ grade, ...view(now.filter((person) => person.grade === grade)) })) }
}

/** Даты и периоды словами и цифрами: модель вправе повторить только то, что есть в результате. */
export const DATA_PERIOD = 'декабрь 2025 – ноябрь 2026'
export const PREVIOUS_PERIOD = 'декабрь 2024 – ноябрь 2025'
const YEAR_AGO_LABEL = '30 ноября 2025 года (30.11.2025)'

/** Чего за прошлый период в базе нет. Список для пользователя: по нему можно догенерировать данные. */
export const NOT_AVAILABLE_LAST_YEAR = [
  'увольнения и текучесть',
  'ФОТ и бюджет по месяцам',
  'численность по месяцам',
  'наём и адаптация',
  'отсутствия, сверхурочные и отпуска',
  'обучение и повышения',
  'опросы (eNPS, вовлечённость), выручка и производительность',
  'compa-ratio (вилки того года) и грейды сотрудников на тот момент',
  'рыночные оклады и льготы того года',
]

/**
 * Что действительно есть про прошлый год: два «снимка» на 30.11.2025. Численность считается по датам приёма и увольнения,
 * оклад год назад хранится только у тех, кто тогда работал и есть в базе; грейд у них нынешний.
 */
const lastYear: TopicFn = (people, c) => {
  const before = monthEnd(addMonths(c.months[0], -1))
  const compared = active(people, c).filter((person) => person.x.salary_prev !== null)
  const salaries = (own: Person[]) => ({
    people_compared: formatNumber(own.length),
    average_salary_year_ago: formatMoney(round(avg(own.map((person) => person.x.salary_prev!)))),
    average_salary_same_people_now: formatMoney(round(avg(own.map((person) => person.salary)))),
  })
  return {
    headcount_year_ago: formatNumber(headcountOn(people, before)),
    headcount_now: formatNumber(active(people, c).length),
    ...salaries(compared),
    by_current_grade: GRADES.map((grade) => ({ grade, ...salaries(compared.filter((person) => person.grade === grade)) })),
  }
}

const turnover: TopicFn = (people, c) => {
  const leavers = leaversOf(people, c)
  const voluntary = leavers.filter((person) => person.term_type === 'voluntary')
  const now = active(people, c)
  const risk = (level: string) => now.filter((person) => person.x.attrition_risk === level)
  const reasons = new Map<string, number>()
  for (const person of leavers) reasons.set(person.x.term_reason ?? 'не указана', (reasons.get(person.x.term_reason ?? 'не указана') ?? 0) + 1)
  const cost = turnoverCost(people, c)

  return {
    voluntary_leavers: formatNumber(voluntary.length),
    voluntary_turnover: formatPercent(voluntaryTurnover(voluntary.length, averageHeadcountOf(people, c))),
    involuntary_leavers: formatNumber(leavers.length - voluntary.length),
    involuntary_share_of_leavers: formatPercent(share(leavers.length - voluntary.length, leavers.length)),
    left_in_first_year: countLabel(leavers.filter((person) => days(person.hire_date, person.term_date!) <= 365).length, leavers.length),
    voluntary_turnover_by_grade: GRADES.map((grade) => {
      const own = people.filter((person) => person.grade === grade)
      const left = voluntary.filter((person) => person.grade === grade).length
      return { grade, voluntary_leavers: formatNumber(left), turnover: formatPercent(voluntaryTurnover(left, averageHeadcountOf(own, c))) }
    }),
    leaving_reasons: [...reasons].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([reason, count]) => ({ reason, count: formatNumber(count) })),
    attrition_risk: {
      high: formatNumber(risk('high').length),
      medium: formatNumber(risk('medium').length),
      high_risk_employees: risk('high')
        .sort((a, b) => a.salary / a.salary_mid - b.salary / b.salary_mid)
        .slice(0, 5)
        .map((person) => ({
          employee_no: person.employee_no,
          position: person.position,
          grade: person.grade,
          tenure_years: formatDecimal(round(tenureYears(person, c.asOf), 1)),
          compa_ratio: formatRatio(person.salary / person.salary_mid),
          critical_role: person.x.is_critical === 1,
        })),
    },
    replacement_cost_per_leaver: formatMoney(round(cost.perLeaver)),
    voluntary_turnover_cost_12m: formatMoney(round(cost.total)),
  }
}

const pay: TopicFn = (people, c) => {
  const now = active(people, c)
  const ratios = now.flatMap((person) => {
    const market = c.market.get(person.grade)
    return market ? [person.salary / market] : []
  })
  const withPrev = now.filter((person) => person.x.salary_prev !== null)
  const raises = withPrev.map((person) => (person.salary / person.x.salary_prev! - 1) * 100)
  const marketRatio = avg(ratios)
  return {
    at_band_minimum: formatNumber(now.filter((person) => person.salary === person.salary_min).length),
    at_band_maximum: formatNumber(now.filter((person) => person.salary === person.salary_max).length),
    compa_ratio: formatRatio(avg(now.map((person) => person.salary / person.salary_mid))),
    below_band_midpoint: countLabel(now.filter((person) => person.salary < person.salary_mid).length, now.length),
    above_band_midpoint: countLabel(now.filter((person) => person.salary > person.salary_mid).length, now.length),
    salary_to_market: formatRatio(marketRatio),
    average_gap_below_market_percent: formatPercent(marketRatio === null ? null : round((1 - marketRatio) * 100, 1)),
    average_salary_now: formatMoney(round(avg(withPrev.map((person) => person.salary)))),
    average_salary_year_ago: formatMoney(round(avg(withPrev.map((person) => person.x.salary_prev!)))),
    average_raise_12m: formatPercent(avg(raises)),
    minimum_wage: formatMoney(MIN_WAGE),
    lowest_paid: [...now]
      .sort((a, b) => a.salary - b.salary)
      .slice(0, 3)
      .map((person) => ({
        employee_no: person.employee_no,
        position: person.position,
        salary: formatMoney(person.salary),
        times_minimum_wage: formatRatio(person.salary / MIN_WAGE),
      })),
  }
}

const budget: TopicFn = (people, c) => {
  const unitIds = new Set(people.map((person) => person.unit_id))
  const own = c.snapshots.filter((row) => unitIds.has(row.unit_id) && c.months.includes(row.month))
  const monthly = c.months.map((month) => {
    const rows = own.filter((row) => row.month === month)
    return { fot: sum(rows.map((row) => row.fot)), budget: sum(rows.map((row) => row.budget_fot)) }
  })
  const last = monthly[monthly.length - 1]
  const now = active(people, c)
  const hired = hiredOf(people, c)
  const leavers = leaversOf(people, c)
  const added = sum(hired.filter((person) => person.term_date === null).map((person) => person.salary))
  const removed = sum(leavers.map((person) => person.salary))
  return {
    fot_per_month: formatMoney(last.fot),
    budget_per_month: formatMoney(last.budget),
    fact_minus_budget_per_month: formatMoney(last.fot - last.budget),
    fact_above_budget: last.fot > last.budget,
    fact_vs_budget_percent: formatPercent(last.budget > 0 ? ((last.fot - last.budget) / last.budget) * 100 : null),
    months_over_budget_12m: formatNumber(monthly.filter((month) => month.fot > month.budget).length),
    fot_12m: formatMoney(sum(monthly.map((month) => month.fot))),
    budget_12m: formatMoney(sum(monthly.map((month) => month.budget))),
    fot_per_employee_per_month: formatMoney(round(now.length > 0 ? last.fot / now.length : null)),
    forecast_next_12m_same_staff: formatMoney(last.fot * 12),
    movements_12m: {
      hired_still_working: formatNumber(hired.filter((person) => person.term_date === null).length),
      fot_added_by_hires_per_month: formatMoney(added),
      leavers: formatNumber(leavers.length),
      fot_removed_by_leavers_per_month: formatMoney(removed),
    },
  }
}

const hiring: TopicFn = (people, c) => {
  const hired = hiredOf(people, c)
  const leavers = leaversOf(people, c)
  const unitIds = new Set(people.map((person) => person.unit_id))
  const funnel = FUNNEL_STAGES.map((stage) => ({
    stage,
    candidates: sum(c.funnel.filter((row) => unitIds.has(row.unit_id) && row.stage === stage).map((row) => row.candidates)),
  }))
  const sources = [...new Set(hired.map((person) => person.x.hire_source))].map((source) => {
    const own = hired.filter((person) => person.x.hire_source === source)
    return { source, hires: own.length, still_working: own.filter((person) => person.term_date === null).length }
  })
  return {
    hired_12m: formatNumber(hired.length),
    left_12m: formatNumber(leavers.length),
    hired_minus_left: formatNumber(hired.length - leavers.length),
    hiring_faster_than_leaving: hired.length > leavers.length,
    average_time_to_fill_days: formatNumber(round(avg(hired.map((person) => person.x.time_to_fill_days)))),
    average_cost_per_hire: formatMoney(round(avg(hired.map((person) => person.x.hire_cost)))),
    by_source: sources
      .sort((a, b) => b.hires - a.hires)
      .map((item) => ({
        source: item.source,
        hires: formatNumber(item.hires),
        share_of_hires: formatPercent(share(item.hires, hired.length)),
        still_working: formatPercent(share(item.still_working, item.hires)),
      })),
    funnel: funnel.map((item, index) => ({
      stage: item.stage,
      candidates: formatNumber(item.candidates),
      conversion_from_previous_stage: index === 0 ? '—' : formatPercent(share(item.candidates, funnel[index - 1].candidates)),
    })),
  }
}

const onboarding: TopicFn = (people, c) => {
  const newcomers = hiredOf(people, c)
  const within = (limit: number) => newcomers.filter((person) => person.term_date !== null && days(person.hire_date, person.term_date) <= limit).length
  return {
    new_hires_12m: formatNumber(newcomers.length),
    left_within_probation_90_days: countLabel(within(90), newcomers.length),
    left_within_6_months: countLabel(within(183), newcomers.length),
    average_onboarding_score_of_5: formatDecimal(round(avg(newcomers.flatMap((person) => (person.x.onboarding_score === null ? [] : [person.x.onboarding_score]))), 1)),
    average_months_to_full_productivity: formatDecimal(round(avg(newcomers.flatMap((person) => (person.x.ramp_months === null ? [] : [person.x.ramp_months]))), 1)),
  }
}

/** Опросы: последний и предыдущий квартал; по нескольким подразделениям значения взвешены численностью. */
const engagement: TopicFn = (people, c) => {
  const unitIds = [...new Set(people.map((person) => person.unit_id))]
  const weights = new Map(unitIds.map((id) => [id, active(people.filter((person) => person.unit_id === id), c).length]))
  const quarters = [...new Set(c.quarters.map((row) => row.quarter))].sort()
  const weighted = (quarter: string, pick: (row: UnitQuarter) => number) => {
    const rows = c.quarters.filter((row) => row.quarter === quarter && weights.has(row.unit_id))
    const total = sum(rows.map((row) => weights.get(row.unit_id) ?? 0))
    return total > 0 ? sum(rows.map((row) => pick(row) * (weights.get(row.unit_id) ?? 0))) / total : null
  }
  const latest = quarters[quarters.length - 1]
  const previous = quarters[quarters.length - 2]
  const enps = weighted(latest, (row) => row.enps)
  const before = previous ? weighted(previous, (row) => row.enps) : null
  return {
    latest_quarter: latest,
    enps: formatDecimal(round(enps, 1)),
    enps_previous_quarter: formatDecimal(round(before, 1)),
    enps_trend: enps === null || before === null ? '—' : enps > before + 0.5 ? 'растёт' : enps < before - 0.5 ? 'падает' : 'без изменений',
    engagement_index_percent: formatPercent(weighted(latest, (row) => row.engagement)),
    top_requests: [...new Set(c.quarters.filter((row) => row.quarter === latest && weights.has(row.unit_id)).map((row) => row.top_request))],
    voluntary_turnover: formatPercent(voluntaryTurnover(leaversOf(people, c).filter((person) => person.term_type === 'voluntary').length, averageHeadcountOf(people, c))),
  }
}

const absence: TopicFn = (people, c) => {
  const now = active(people, c)
  const absenceDays = avg(now.map((person) => person.x.absence_days))
  return {
    average_absence_days_per_year: formatDecimal(round(absenceDays, 1)),
    absence_rate: formatPercent(absenceDays === null ? null : (absenceDays / 250) * 100),
    average_overtime_hours_per_month: formatDecimal(round(avg(now.map((person) => person.x.overtime_hours)), 1)),
    overtime_over_20_hours: countLabel(now.filter((person) => person.x.overtime_hours > 20).length, now.length),
    average_unused_vacation_days: formatDecimal(round(avg(now.map((person) => person.x.unused_vacation_days)), 1)),
    unused_vacation_over_28_days: countLabel(now.filter((person) => person.x.unused_vacation_days > 28).length, now.length),
    total_unused_vacation_days: formatNumber(sum(now.map((person) => person.x.unused_vacation_days))),
  }
}

const TRAINED_HOURS = 40

const learning: TopicFn = (people, c) => {
  const now = active(people, c)
  const base = workedInPeriod(people, c)
  const group = (own: Person[]) => ({
    people: formatNumber(own.length),
    average_performance_of_5: formatDecimal(round(avg(own.map((person) => person.x.performance)), 1)),
    left_in_period: formatPercent(share(own.filter((person) => person.term_date !== null).length, own.length)),
  })
  return {
    average_training_hours: formatDecimal(round(avg(now.map((person) => person.x.training_hours)), 1)),
    promoted_or_moved_12m: countLabel(now.filter((person) => person.x.promotions > 0).length, now.length),
    ready_for_promotion: formatNumber(now.filter((person) => person.x.ready_for_promotion === 1).length),
    ready_for_promotion_employees: now
      .filter((person) => person.x.ready_for_promotion === 1)
      .sort((a, b) => b.x.performance - a.x.performance || b.salary / b.salary_mid - a.salary / a.salary_mid)
      .slice(0, 5)
      .map((person) => ({ employee_no: person.employee_no, position: person.position, grade: person.grade, performance_of_5: formatNumber(person.x.performance) })),
    training_effect: {
      note: `Сравнение тех, кто учился ${TRAINED_HOURS} часов и больше, с остальными`,
      trained: group(base.filter((person) => person.x.training_hours >= TRAINED_HOURS)),
      others: group(base.filter((person) => person.x.training_hours < TRAINED_HOURS)),
    },
  }
}

const diversity: TopicFn = (people, c) => {
  const now = active(people, c)
  const women = now.filter((person) => person.x.gender === 'F')
  const men = now.filter((person) => person.x.gender === 'M')
  const compa = (own: Person[]) => avg(own.map((person) => person.salary / person.salary_mid))
  const womenCompa = compa(women)
  const menCompa = compa(men)
  // Разрыв считаем внутри «подразделение × грейд» и усредняем с весом по числу людей в клетке: так не мешает то,
  // что мужчины и женщины по-разному распределены по подразделениям и грейдам.
  const cells = new Map<string, Person[]>()
  for (const person of now) {
    const key = `${person.unit_id}:${person.grade}`
    cells.set(key, [...(cells.get(key) ?? []), person])
  }
  let gapSum = 0
  let gapWeight = 0
  for (const cell of cells.values()) {
    const f = compa(cell.filter((person) => person.x.gender === 'F'))
    const m = compa(cell.filter((person) => person.x.gender === 'M'))
    if (f === null || m === null || m === 0) continue
    gapSum += ((m - f) / m) * cell.length
    gapWeight += cell.length
  }
  const leaders = now.filter(isLeader)
  const year = Number(c.asOf.slice(0, 4))
  const ages = now.map((person) => year - person.x.birth_year)
  const bucket = (from: number, to: number) => ages.filter((age) => age >= from && age <= to).length
  return {
    women: countLabel(women.length, now.length),
    men: countLabel(men.length, now.length),
    women_among_leaders_g4_g5: countLabel(leaders.filter((person) => person.x.gender === 'F').length, leaders.length),
    compa_ratio_women: formatRatio(womenCompa),
    compa_ratio_men: formatRatio(menCompa),
    // Положительный разрыв: у женщин оплата ниже относительно вилки грейда (при одинаковых подразделении и грейде).
    pay_gap_percent: formatPercent(gapWeight > 0 ? round((gapSum / gapWeight) * 100, 1) : null),
    average_salary_women: formatMoney(round(avg(women.map((person) => person.salary)))),
    average_salary_men: formatMoney(round(avg(men.map((person) => person.salary)))),
    average_age: formatDecimal(round(avg(ages), 1)),
    age_groups: [
      { group: 'до 30', ...countLabel(bucket(0, 29), ages.length) },
      { group: '30–39', ...countLabel(bucket(30, 39), ages.length) },
      { group: '40–49', ...countLabel(bucket(40, 49), ages.length) },
      { group: '50 и старше', ...countLabel(bucket(50, 200), ages.length) },
    ],
  }
}

const productivity: TopicFn = (people, c) => {
  const now = active(people, c)
  const unitIds = new Set(people.map((person) => person.unit_id))
  const quarters = [...new Set(c.quarters.map((row) => row.quarter))].sort()
  const rows = c.quarters.filter((row) => unitIds.has(row.unit_id))
  const revenue = sum(rows.map((row) => row.revenue))
  const heads = averageHeadcountOf(people, c)
  const index = (quarter: string) => {
    const own = rows.filter((row) => row.quarter === quarter)
    const weights = own.map((row) => active(people.filter((person) => person.unit_id === row.unit_id), c).length)
    const total = sum(weights)
    return total > 0 ? sum(own.map((row, i) => row.productivity * weights[i])) / total : null
  }
  const latest = index(quarters[quarters.length - 1])
  const previous = index(quarters[quarters.length - 2])
  const r = pearson(now.map((person) => person.x.performance), now.map((person) => person.salary / person.salary_mid))
  return {
    revenue_12m: formatMoney(revenue),
    revenue_per_employee_12m: formatMoney(round(heads > 0 ? revenue / heads : null)),
    productivity_index: formatDecimal(round(latest, 1)),
    productivity_index_previous_quarter: formatDecimal(round(previous, 1)),
    productivity_trend: latest === null || previous === null ? '—' : latest > previous + 0.5 ? 'растёт' : latest < previous - 0.5 ? 'падает' : 'без изменений',
    average_performance_of_5: formatDecimal(round(avg(now.map((person) => person.x.performance)), 1)),
    performance_vs_pay: {
      note: 'Compa-ratio: оклад к середине вилки. Корреляция от −1 до 1: чем ближе к 0, тем слабее связь оценки с окладом',
      correlation: formatRatio(r),
      by_rating: [1, 2, 3, 4, 5].map((rating) => {
        const own = now.filter((person) => person.x.performance === rating)
        return { rating: formatNumber(rating), people: formatNumber(own.length), average_compa_ratio: formatRatio(avg(own.map((person) => person.salary / person.salary_mid))) }
      }),
    },
  }
}

const benefits: TopicFn = (people, c) => {
  const now = active(people, c)
  const names = (person: Person) => (person.x.benefits ? person.x.benefits.split(',') : [])
  const perBenefit = Object.entries(BENEFITS)
    .map(([name, cost]) => {
      const users = now.filter((person) => names(person).includes(name)).length
      return { name, users, cost: users * cost }
    })
    .sort((a, b) => b.users - a.users)
  const base = workedInPeriod(people, c)
  const group = (own: Person[]) => ({ people: formatNumber(own.length), left_in_period: formatPercent(share(own.filter((person) => person.term_date !== null).length, own.length)) })
  return {
    benefit_cost_per_employee_per_month: formatMoney(round(now.length > 0 ? sum(perBenefit.map((item) => item.cost)) / now.length : null)),
    benefits_cost_total_per_month: formatMoney(sum(perBenefit.map((item) => item.cost))),
    most_used: perBenefit[0]?.name ?? '—',
    usage: perBenefit.map((item) => ({ benefit: item.name, users: formatNumber(item.users), share_of_employees: formatPercent(share(item.users, now.length)), cost_per_month: formatMoney(item.cost) })),
    retention_effect: {
      note: 'Сравнение тех, кто пользуется тремя льготами и больше, с остальными',
      three_or_more: group(base.filter((person) => names(person).length >= 3)),
      fewer: group(base.filter((person) => names(person).length < 3)),
    },
  }
}

const criticalRoles: TopicFn = (people, c) => {
  const critical = active(people, c).filter((person) => person.x.is_critical === 1)
  const without = critical.filter((person) => person.x.has_successor === 0)
  const positions = new Map<string, number>()
  for (const person of without) positions.set(person.position, (positions.get(person.position) ?? 0) + 1)
  return {
    critical_roles: formatNumber(critical.length),
    without_successor: countLabel(without.length, critical.length),
    critical_with_high_attrition_risk: formatNumber(critical.filter((person) => person.x.attrition_risk === 'high').length),
    positions_without_successor: [...positions].sort((a, b) => b[1] - a[1]).slice(0, 4).map(([position, count]) => ({ position, count: formatNumber(count) })),
  }
}

const TOPICS: Record<HrTopicId, { run: TopicFn; method: string }> = {
  structure: { run: structure, method: 'Работающие на последний день периода. Руководители это грейды G4 и G5; сотрудников на руководителя = (все − руководители) / руководители' },
  turnover: {
    run: turnover,
    method:
      'Текучесть за 12 месяцев. Первый год: ушёл не позже чем через 365 дней после приёма. Стоимость замены одного ушедшего = средняя стоимость найма + два месячных оклада на адаптацию; стоимость текучести = добровольные уходы × стоимость замены. Это оценка',
  },
  pay: { run: pay, method: 'Работающие на последний день периода. compa_ratio: оклад к середине вилки грейда в компании (1,00 середина, ниже 1 ниже середины); below_band_midpoint и above_band_midpoint: сколько сотрудников ниже и выше середины вилки. Рынок это рыночная середина грейда: salary_to_market = оклад / рынок (ниже 1 значит ниже рынка), average_gap_below_market_percent: на сколько процентов в среднем оклады ниже рынка (минус значит выше). Прибавка за год считается по тем, кто работал год назад' },
  budget: { run: budget, method: 'ФОТ месячный, факт из срезов по месяцам и бюджет из тех же срезов. Прогноз: нынешний ФОТ × 12 при неизменном составе и окладах. Движения: оклады принятых за период (кто ещё работает) и ушедших' },
  hiring: { run: hiring, method: 'Наём за 12 месяцев. Воронка: сколько кандидатов дошло до каждого этапа. still_working: доля принятых из источника, кто ещё работает' },
  onboarding: { run: onboarding, method: 'Новички это принятые за 12 месяцев. Испытательный срок 90 дней, оценка адаптации от 1 до 5' },
  engagement: { run: engagement, method: 'Опросы по кварталам: eNPS от −100 до 100, индекс вовлечённости в процентах. Для нескольких подразделений значения взвешены численностью' },
  absence: { run: absence, method: 'Работающие на последний день периода. Дни отсутствия: больничные и другие причины за год; доля отсутствий = среднее число дней / 250 рабочих дней в году; сверхурочные в часах за месяц' },
  learning: { run: learning, method: 'Работающие на последний день периода. Эффект обучения: сравнение учившихся 40 часов и больше с остальными среди всех, кто работал в периоде' },
  diversity: { run: diversity, method: 'Работающие на последний день периода. Разрыв в оплате считается по compa-ratio (оклад к середине вилки) внутри каждой пары «подразделение × грейд» и усредняется по числу людей; положительный значит, что у женщин ниже. Это честнее разницы средних окладов: та зависит от того, кто в каком грейде' },
  productivity: { run: productivity, method: 'Выручка условно распределена по подразделениям, за 12 месяцев (четыре квартала). Индекс производительности: 100 — базовый уровень' },
  benefits: { run: benefits, method: 'Работающие на последний день периода; стоимость льготы на человека в месяц одинакова по компании' },
  critical_roles: { run: criticalRoles, method: 'Работающие на последний день периода; критичность и наличие преемника отмечены в данных сотрудника' },
  grades: { run: grades, method: 'Работающие на последний день периода; средний оклад и compa-ratio по грейдам G1–G5. «—» значит, что в этом грейде никого нет' },
  last_year: {
    run: lastYear,
    method: `Данные есть только за ${DATA_PERIOD}. Полных данных за тот же период прошлого года (${PREVIOUS_PERIOD}) нет. Есть только значения на ${YEAR_AGO_LABEL}: численность и оклад тех же сотрудников, по нынешнему грейду`,
  },
}

export async function hrData(db: Db, topic: HrTopicId, unit?: string) {
  const c = await loadHrContext(db)
  if (c === null) return null
  const { run, method } = TOPICS[topic]
  const units = c.units.filter((item) => unit === undefined || item.name === unit)
  return {
    topic,
    period: { from: c.months[0], to: c.lastMonth, as_of: c.asOf },
    method,
    // Только для прошлого года: что именно отсутствует, чтобы модель это назвала, а не придумала.
    ...(topic === 'last_year' ? { full_period_available: false, not_available: NOT_AVAILABLE_LAST_YEAR } : {}),
    found: units.length,
    units: units.map((item) => ({ name: item.name, ...run(c.people.filter((person) => person.unit_id === item.id), c) })),
    // Итог по всей компании считается кодом и не зависит от фильтра: модель не должна складывать подразделения сама.
    company_total: run(c.people, c),
  }
}
