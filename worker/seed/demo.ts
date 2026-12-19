// Демо-данные для тем HR-аналитики сверх основной схемы: возраст и пол, оценки, обучение, отсутствия, риск ухода,
// причины увольнений, найм, адаптация, опросы, воронка, рынок. Чистая функция: ничего не пишет в базу.
//
// Всё выводится из строки сотрудника и номера: одинаковый (seed, сотрудник) даёт одинаковые данные. Поэтому те же данные
// можно досоздать для уже существующей базы (ensureSeeded), не зная, с каким seed она была создана.
// Как и в основном генераторе, перекосы заданы планом по подразделениям, а не случайностью: у Наземной службы
// низкая вовлечённость и много сверхурочных, ТОиР недоплачивают и некому передать дела, Коммерция впереди.
import { monthEnd } from '../../shared/metrics.ts'
import { GRADES, type Employee, type OrgUnit } from '../../shared/types.ts'
import { PERIOD_END } from './generate.ts'
import { createRandom, type Random } from './random.ts'

export const AS_OF = monthEnd(PERIOD_END)
/** С этой даты приняты «новички» и считаются найм и адаптация. */
export const WINDOW_START = '2025-12-01'
/** Накануне периода: тогда у работающих был прежний оклад. */
export const YEAR_AGO = '2025-11-30'
export const QUARTERS = ['2026-Q1', '2026-Q2', '2026-Q3', '2026-Q4'] as const
export const FUNNEL_STAGES = ['Отклики', 'Собеседования', 'Офферы', 'Выходы'] as const

export const SOURCES = ['hh.kz', 'Рекомендации сотрудников', 'Агентство', 'Сайт компании', 'Выпускники вузов'] as const
const SOURCE_WEIGHT: [string, number][] = [['hh.kz', 40], ['Рекомендации сотрудников', 20], ['Агентство', 15], ['Сайт компании', 15], ['Выпускники вузов', 10]]
/** Во сколько раз источник дешевле или дороже среднего найма. */
const SOURCE_COST: Record<string, number> = { 'hh.kz': 1, 'Рекомендации сотрудников': 0.4, Агентство: 1.8, 'Сайт компании': 0.5, 'Выпускники вузов': 0.7 }

/** Льготы и стоимость одной льготы на человека в месяц, ₸. */
export const BENEFITS: Record<string, number> = { ДМС: 18_000, Питание: 12_000, Спорт: 6_000, Обучение: 10_000, 'Авиабилеты со скидкой': 8_000 }

const VOLUNTARY_REASONS = ['Оплата', 'График и нагрузка', 'Нет роста', 'Отношения с руководителем', 'Переезд или семья', 'Другая работа'] as const
const INVOLUNTARY_REASONS: [string, number][] = [['Сокращение', 2], ['Дисциплина', 2], ['Результаты оценки', 3]]

interface Profile {
  /** Доля женщин на младших грейдах. */
  female: number
  /** Среднее за месяц: сверхурочные (часы), дни отсутствия за год, неиспользованный отпуск, часы обучения. */
  overtime: number
  absence: number
  vacation: number
  training: number
  /** Доля сотрудников с высоким риском ухода, критичных должностей и тех из них, у кого есть преемник. */
  risk: number
  critical: number
  successor: number
  /** Вес причин добровольного ухода в порядке VOLUNTARY_REASONS. */
  reasons: number[]
  /** Типичные дни закрытия вакансии, стоимость найма, оценка адаптации и месяцы выхода на норму. */
  fill: number
  hireCost: number
  onboarding: number
  ramp: number
  /** Средняя прибавка к окладу за год. */
  raise: number
  /** Квартальная выручка на человека, ₸; изменение eNPS и индекса за квартал; eNPS в первом квартале. */
  revenuePerHead: number
  enps: number
  enpsTrend: number
  productivityTrend: number
  topRequest: string
  /** Множитель воронки: сколько кандидатов приходится на одного принятого. */
  funnel: number
}

const DEFAULT_PROFILE: Profile = {
  female: 0.5, overtime: 10, absence: 6, vacation: 10, training: 30, risk: 0.08, critical: 0.1, successor: 0.6,
  reasons: [2, 2, 2, 1, 1, 2], fill: 35, hireCost: 300_000, onboarding: 3.5, ramp: 4, raise: 0.06,
  revenuePerHead: 4_000_000, enps: 20, enpsTrend: 0, productivityTrend: 0, topRequest: 'Прозрачные критерии премирования', funnel: 1,
}

const PROFILES: Record<string, Profile> = {
  Бортпроводники: {
    ...DEFAULT_PROFILE, female: 0.78, overtime: 12, absence: 7, vacation: 9, training: 46, risk: 0.08, critical: 0.1, successor: 0.7,
    reasons: [2, 4, 1, 1, 2, 2], fill: 25, hireCost: 260_000, onboarding: 3.8, ramp: 3, raise: 0.06, revenuePerHead: 4_500_000,
    enps: 28, enpsTrend: 1, productivityTrend: 0, topRequest: 'Гибкий график и отдых между рейсами', funnel: 1.2,
  },
  'Наземная служба': {
    ...DEFAULT_PROFILE, female: 0.55, overtime: 24, absence: 11, vacation: 18, training: 20, risk: 0.16, critical: 0.08, successor: 0.5,
    reasons: [4, 5, 2, 2, 1, 2], fill: 30, hireCost: 220_000, onboarding: 3.0, ramp: 4, raise: 0.04, revenuePerHead: 3_600_000,
    enps: 3, enpsTrend: -5, productivityTrend: -2, topRequest: 'Меньше сверхурочных и ночных смен', funnel: 1.4,
  },
  ТОиР: {
    ...DEFAULT_PROFILE, female: 0.12, overtime: 18, absence: 6, vacation: 12, training: 50, risk: 0.07, critical: 0.4, successor: 0.3,
    reasons: [7, 2, 2, 1, 0, 3], fill: 55, hireCost: 520_000, onboarding: 3.4, ramp: 6, raise: 0.02, revenuePerHead: 5_200_000,
    enps: 12, enpsTrend: -2, productivityTrend: 0, topRequest: 'Пересмотр окладов и обновление инструмента', funnel: 2.2,
  },
  Коммерция: {
    ...DEFAULT_PROFILE, female: 0.52, overtime: 8, absence: 4, vacation: 8, training: 30, risk: 0.03, critical: 0.16, successor: 0.8,
    reasons: [1, 1, 3, 1, 1, 2], fill: 28, hireCost: 350_000, onboarding: 4.2, ramp: 3, raise: 0.09, revenuePerHead: 9_500_000,
    enps: 42, enpsTrend: 2, productivityTrend: 3, topRequest: 'Карьерный рост и бонусы за результат', funnel: 0.9,
  },
  'Бэк-офис': {
    ...DEFAULT_PROFILE, female: 0.7, overtime: 6, absence: 6, vacation: 11, training: 25, risk: 0.06, critical: 0.12, successor: 0.55,
    reasons: [3, 1, 2, 1, 2, 2], fill: 33, hireCost: 280_000, onboarding: 3.6, ramp: 4, raise: 0.05, revenuePerHead: 2_000_000,
    enps: 20, enpsTrend: 0, productivityTrend: 1, topRequest: 'Удалённый формат хотя бы два дня в неделю', funnel: 1,
  },
}

const profileFor = (unitName: string) => PROFILES[unitName] ?? DEFAULT_PROFILE

/** Структура строки таблицы employee_extras. */
export interface EmployeeExtra {
  employee_no: string
  gender: 'F' | 'M'
  birth_year: number
  performance: number
  training_hours: number
  promotions: number
  ready_for_promotion: 0 | 1
  absence_days: number
  overtime_hours: number
  unused_vacation_days: number
  attrition_risk: 'low' | 'medium' | 'high' | null
  is_critical: 0 | 1
  has_successor: 0 | 1
  term_reason: string | null
  hire_source: string
  time_to_fill_days: number
  hire_cost: number
  onboarding_score: number | null
  ramp_months: number | null
  salary_prev: number | null
  benefits: string
}

export interface UnitQuarter {
  unit_id: number
  quarter: string
  revenue: number
  enps: number
  engagement: number
  productivity: number
  top_request: string
}

export interface FunnelRow {
  unit_id: number
  stage: string
  position: number
  candidates: number
}

export interface MarketRow {
  grade: string
  market_mid: number
}

export interface DemoData {
  extras: EmployeeExtra[]
  quarters: UnitQuarter[]
  funnel: FunnelRow[]
  market: MarketRow[]
}

function hashString(text: string) {
  let hash = 2166136261
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i)
    hash = Math.imul(hash, 16777619)
  }
  return hash >>> 0
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))
const unit01 = (random: Random) => random.int(0, 9999) / 10000
/** Целое около среднего: от 0,3 до 1,7 от него. */
const around = (random: Random, mean: number) => Math.max(0, Math.round(mean * (0.3 + unit01(random) * 1.4)))
const years = (from: string, to: string) => (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / (365.25 * 86_400_000)

function weighted<T>(random: Random, items: readonly (readonly [T, number])[]): T {
  const total = items.reduce((sum, [, weight]) => sum + weight, 0)
  let roll = unit01(random) * total
  for (const [item, weight] of items) {
    roll -= weight
    if (roll < 0) return item
  }
  return items[items.length - 1][0]
}

function deriveExtra(employee: Employee, unitName: string, seed: number): EmployeeExtra {
  const random = createRandom((seed ^ hashString(employee.employee_no)) >>> 0)
  const profile = profileFor(unitName)
  const gradeIndex = GRADES.indexOf(employee.grade)
  const active = employee.term_date === null
  const leftVoluntarily = employee.term_type === 'voluntary'
  const compa = employee.salary_mid > 0 ? employee.salary / employee.salary_mid : 1
  const tenure = years(employee.hire_date, employee.term_date ?? AS_OF)

  // Чем выше грейд и оклад относительно вилки, тем реже женщины: отсюда разрыв в оплате и мало женщин среди руководителей.
  const female = clamp(profile.female - 0.1 * gradeIndex - 1.5 * (compa - 1), 0.03, 0.95)
  const gender = unit01(random) < female ? 'F' : 'M'
  const age = clamp(Math.round(21 + tenure * 0.8 + gradeIndex * 3 + random.int(0, 14)), 20, 62)

  // Уволенные учились меньше: так видно, что обучение связано с удержанием.
  const trainingHours = Math.round(around(random, profile.training) * (active || !leftVoluntarily ? 1 : 0.7))
  const performance = clamp(Math.round(3 + (compa - 1) * 2.5 + (trainingHours >= 40 ? 0.5 : -0.1) + random.jitter(3)), 1, 5)
  const overtime = around(random, profile.overtime)

  let risk: EmployeeExtra['attrition_risk'] = null
  if (active) {
    const high = profile.risk * (compa < 0.9 ? 2 : 1) + (overtime > profile.overtime * 1.3 ? 0.08 : 0) + (performance >= 4 && compa < 0.95 ? 0.05 : 0)
    const roll = unit01(random)
    risk = roll < high ? 'high' : roll < high + 0.25 ? 'medium' : 'low'
  }

  const critical = random.chance(profile.critical)
  const termReason = active
    ? null
    : leftVoluntarily
      ? weighted(random, VOLUNTARY_REASONS.map((reason, index) => [reason, profile.reasons[index]] as const))
      : weighted(random, INVOLUNTARY_REASONS)

  const source = weighted(random, SOURCE_WEIGHT)
  const newcomer = employee.hire_date >= WINDOW_START
  const hadSalaryYearAgo = employee.hire_date <= YEAR_AGO
  const raise = random.chance(0.15) ? 0 : Math.max(0, profile.raise + random.jitter(0.08))

  const benefitNames = random.shuffle(Object.keys(BENEFITS))
  const benefitCount = active || !leftVoluntarily ? random.int(1, 4) : random.int(0, 3)

  return {
    employee_no: employee.employee_no,
    gender,
    birth_year: Number(AS_OF.slice(0, 4)) - age,
    performance,
    training_hours: trainingHours,
    promotions: active && tenure >= 1 && random.chance(0.14) ? 1 : 0,
    ready_for_promotion: active && performance >= 4 && tenure >= 1.5 && gradeIndex < 4 && random.chance(0.7) ? 1 : 0,
    absence_days: around(random, profile.absence),
    overtime_hours: overtime,
    unused_vacation_days: around(random, profile.vacation),
    attrition_risk: risk,
    is_critical: critical ? 1 : 0,
    has_successor: critical && random.chance(profile.successor) ? 1 : 0,
    term_reason: termReason,
    hire_source: source,
    time_to_fill_days: random.int(Math.round(profile.fill * 0.7), Math.round(profile.fill * 1.3)),
    hire_cost: Math.round((profile.hireCost * SOURCE_COST[source] * (0.7 + unit01(random) * 0.6)) / 1000) * 1000,
    onboarding_score: newcomer ? clamp(Math.round(profile.onboarding + random.jitter(2.4)), 1, 5) : null,
    ramp_months: newcomer ? random.int(Math.max(1, profile.ramp - 1), profile.ramp + 2) : null,
    salary_prev: hadSalaryYearAgo ? Math.round(employee.salary / (1 + raise) / 1000) * 1000 : null,
    benefits: benefitNames.slice(0, benefitCount).join(','),
  }
}

const MARKET_FACTOR: Record<string, number> = { G1: 1.04, G2: 1.03, G3: 1.06, G4: 1.02, G5: 1 }

/** Все демо-данные для уже существующих подразделений и сотрудников. */
export function deriveDemo(units: OrgUnit[], employees: Employee[], seed: number): DemoData {
  const nameById = new Map(units.map((unit) => [unit.id, unit.name]))
  const extras = employees.map((employee) => deriveExtra(employee, nameById.get(employee.unit_id) ?? '', seed))

  // Рынок: середина вилки грейда с небольшой надбавкой.
  const mids = new Map<string, number>()
  for (const employee of employees) mids.set(employee.grade, employee.salary_mid)
  const market = [...mids].sort(([a], [b]) => a.localeCompare(b)).map(([grade, mid]) => ({
    grade,
    market_mid: Math.round((mid * (MARKET_FACTOR[grade] ?? 1.03)) / 1000) * 1000,
  }))

  const quarters: UnitQuarter[] = []
  const funnel: FunnelRow[] = []
  for (const unit of units) {
    const profile = profileFor(unit.name)
    const random = createRandom((seed ^ hashString(`unit:${unit.name}`)) >>> 0)
    const head = employees.filter((employee) => employee.unit_id === unit.id && employee.term_date === null).length
    QUARTERS.forEach((quarter, index) => {
      const enps = profile.enps + profile.enpsTrend * index + random.int(-2, 2)
      quarters.push({
        unit_id: unit.id,
        quarter,
        revenue: Math.round((head * profile.revenuePerHead * (1 + 0.02 * profile.productivityTrend * index + random.jitter(0.04))) / 100_000) * 100_000,
        enps,
        engagement: clamp(Math.round(58 + enps * 0.35), 20, 95),
        productivity: Math.round(100 + profile.productivityTrend * index * 1.5 + random.int(-1, 1)),
        top_request: profile.topRequest,
      })
    })

    const hires = employees.filter((employee) => employee.unit_id === unit.id && employee.hire_date >= WINDOW_START).length
    const counts = [Math.round(hires * 40 * profile.funnel), Math.round(hires * 5.5 * profile.funnel), Math.round(hires * 1.35), hires]
    FUNNEL_STAGES.forEach((stage, index) => funnel.push({ unit_id: unit.id, stage, position: index + 1, candidates: counts[index] }))
  }

  return { extras, quarters, funnel, market }
}
