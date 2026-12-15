// Синтетические данные вымышленной авиакомпании SAMGAU. Чистая функция: ничего не пишет в базу.
import { monthEnd, monthSnapshot, monthStart, periodMonths } from '../../shared/metrics.ts'
import {
  MIN_WAGE,
  type Employee,
  type Grade,
  type OrgUnit,
  type Snapshot,
  type TermType,
} from '../../shared/types.ts'
import { addDays, createRandom, randomDate, type Random } from './random.ts'

export const DEFAULT_SEED = 2026
/** Последний месяц данных; период фиксирован, чтобы одинаковый seed всегда давал одинаковые данные. */
export const PERIOD_END = '2026-11'
export const MONTHS = periodMonths(PERIOD_END)

const PERIOD_START = monthStart(MONTHS[0])
const LAST_HIRE_DAY = '2026-11-15'

// Вилки окладов по грейдам. min не выше 0,78 от mid и max не ниже 1,1 от mid, поэтому обычные
// оклады никогда не попадают на границы вилки: на границах только специально заданные 5 + 5 человек.
const BANDS: Record<Grade, { min: number; mid: number; max: number }> = {
  G1: { min: 86_000, mid: 110_000, max: 130_000 },
  G2: { min: 115_000, mid: 150_000, max: 180_000 },
  G3: { min: 165_000, mid: 215_000, max: 260_000 },
  G4: { min: 245_000, mid: 320_000, max: 390_000 },
  G5: { min: 370_000, mid: 480_000, max: 590_000 },
}
const GRADE_WEIGHTS: [Grade, number][] = [
  ['G1', 0.15],
  ['G2', 0.35],
  ['G3', 0.3],
  ['G4', 0.15],
  ['G5', 0.05],
]

interface UnitPlan {
  unit: OrgUnit
  /** Всего сотрудников подразделения за период, включая уволенных. */
  size: number
  voluntary: number
  involuntary: number
  /** Кто из уволенных пришёл и ушёл в одном месяце (типы увольнений). */
  sameMonth: TermType[]
  positions: string[]
  /** Средний оклад относительно salary_mid и разброс вокруг него. */
  salaryFactor: number
  salarySpread: number
  /** Бюджет ФОТ относительно факта. */
  budgetFactor: number
}

// Перекосы заданы явно, а не вероятностями, поэтому держатся при любом seed:
// Наземная служба: добровольных увольнений вдвое больше в пересчёте на численность;
// ТОиР: оклады около 0,85 от mid; Бэк-офис: бюджет ФОТ ниже факта; Коммерция: без увольнений.
export const PLANS: UnitPlan[] = [
  {
    unit: { id: 1, name: 'Бортпроводники' },
    size: 55,
    voluntary: 6,
    involuntary: 2,
    sameMonth: ['involuntary'],
    positions: ['Бортпроводник', 'Старший бортпроводник', 'Бригадир', 'Инструктор'],
    salaryFactor: 1,
    salarySpread: 0.16,
    budgetFactor: 1.05,
  },
  {
    unit: { id: 2, name: 'Наземная служба' },
    size: 50,
    voluntary: 10,
    involuntary: 3,
    sameMonth: ['voluntary', 'voluntary'],
    positions: ['Агент по регистрации', 'Агент по обслуживанию', 'Диспетчер', 'Специалист по багажу'],
    salaryFactor: 1,
    salarySpread: 0.16,
    budgetFactor: 1.05,
  },
  {
    unit: { id: 3, name: 'ТОиР' },
    size: 40,
    voluntary: 4,
    involuntary: 1,
    sameMonth: [],
    positions: ['Авиатехник', 'Инженер по ТОиР', 'Механик', 'Мастер смены'],
    salaryFactor: 0.85,
    salarySpread: 0.08,
    budgetFactor: 1.05,
  },
  {
    unit: { id: 4, name: 'Коммерция' },
    size: 25,
    voluntary: 0,
    involuntary: 0,
    sameMonth: [],
    positions: ['Менеджер по продажам', 'Аналитик выручки', 'Специалист по тарифам', 'Руководитель группы'],
    salaryFactor: 1,
    salarySpread: 0.16,
    budgetFactor: 1.05,
  },
  {
    unit: { id: 5, name: 'Бэк-офис' },
    size: 30,
    voluntary: 3,
    involuntary: 1,
    sameMonth: [],
    positions: ['Бухгалтер', 'Специалист по кадрам', 'Юрист', 'Экономист'],
    salaryFactor: 1,
    salarySpread: 0.16,
    budgetFactor: 0.92,
  },
]

const TOIR_ID = 3
const EDGE_COUNT = 5

type NewEmployee = Omit<Employee, 'employee_no'>

function pickGrade(random: Random): Grade {
  const roll = random.int(0, 9999) / 10000
  let total = 0
  for (const [grade, weight] of GRADE_WEIGHTS) {
    total += weight
    if (roll < total) return grade
  }
  return 'G5'
}

/** Сотрудник без дат: грейд, должность и оклад по вилке. */
function person(plan: UnitPlan, random: Random) {
  const grade = pickGrade(random)
  const band = BANDS[grade]
  const salary = Math.round((band.mid * (plan.salaryFactor + random.jitter(plan.salarySpread))) / 1000) * 1000
  return {
    unit_id: plan.unit.id,
    grade,
    position: random.pick(plan.positions),
    salary: Math.max(salary, MIN_WAGE),
    salary_min: band.min,
    salary_mid: band.mid,
    salary_max: band.max,
  }
}

/** Даты сотрудника подразделения: те, кто остаётся, и те, кто уволился в течение периода. */
function unitEmployees(plan: UnitPlan, random: Random): NewEmployee[] {
  const leavers = [
    ...Array.from({ length: plan.voluntary }, () => ({ type: 'voluntary' as TermType, sameMonth: false })),
    ...Array.from({ length: plan.involuntary }, () => ({ type: 'involuntary' as TermType, sameMonth: false })),
  ]
  for (const type of plan.sameMonth) {
    const leaver = leavers.find((item) => item.type === type && !item.sameMonth)
    if (!leaver) throw new Error(`В плане ${plan.unit.name} нет уволенных типа ${type}`)
    leaver.sameMonth = true
  }

  const result: NewEmployee[] = []

  for (const leaver of leavers) {
    let hire_date: string
    let term_date: string
    if (leaver.sameMonth) {
      // Пришёл и ушёл в одном месяце, не в последний день.
      const month = random.pick(MONTHS)
      hire_date = `${month}-${String(random.int(2, 10)).padStart(2, '0')}`
      term_date = `${month}-${String(random.int(15, 25)).padStart(2, '0')}`
    } else {
      const month = random.pick(MONTHS)
      term_date = `${month}-${String(random.int(1, 28)).padStart(2, '0')}`
      // Четверть уволенных пришла уже в течение периода, остальные работали раньше.
      const hiredInPeriod = random.chance(0.25) && addDays(term_date, -45) >= PERIOD_START
      hire_date = hiredInPeriod
        ? randomDate(random, PERIOD_START, addDays(term_date, -45))
        : randomDate(random, '2015-01-01', '2025-10-31')
    }
    result.push({ ...person(plan, random), hire_date, term_date, term_type: leaver.type })
  }

  for (let i = result.length; i < plan.size; i += 1) {
    const hire_date = random.chance(0.15)
      ? randomDate(random, PERIOD_START, LAST_HIRE_DAY)
      : randomDate(random, '2014-01-01', monthEnd('2025-11'))
    result.push({ ...person(plan, random), hire_date, term_date: null, term_type: 'none' })
  }

  return result
}

/** Срезы по месяцам из сотрудников той же функцией, что и в метриках (shared/metrics.ts). */
export function buildSnapshots(employees: Employee[], plans: UnitPlan[], months: string[]): Snapshot[] {
  return plans.flatMap((plan) => {
    const own = employees.filter((employee) => employee.unit_id === plan.unit.id)
    return months.map((month) => {
      const snapshot = monthSnapshot(own, month)
      return {
        month,
        unit_id: plan.unit.id,
        ...snapshot,
        budget_fot: Math.round((snapshot.fot * plan.budgetFactor) / 1000) * 1000,
      }
    })
  })
}

export interface Dataset {
  orgUnits: OrgUnit[]
  employees: Employee[]
  snapshots: Snapshot[]
}

export function generateDataset(seed: number): Dataset {
  const random = createRandom(seed)
  const people = PLANS.flatMap((plan) => unitEmployees(plan, random))

  // Граничные случаи: 5 окладов ровно на salary_min и 5 на salary_max среди работающих вне ТОиР.
  const candidates = random.shuffle(
    people.filter((employee) => employee.term_date === null && employee.unit_id !== TOIR_ID),
  )
  candidates.slice(0, EDGE_COUNT).forEach((employee) => (employee.salary = employee.salary_min))
  candidates.slice(EDGE_COUNT, EDGE_COUNT * 2).forEach((employee) => (employee.salary = employee.salary_max))

  // Номера по порядку приёма: у давно работающих они меньше.
  const employees: Employee[] = people
    .map((employee, index) => ({ employee, index }))
    .sort((a, b) => a.employee.hire_date.localeCompare(b.employee.hire_date) || a.index - b.index)
    .map(({ employee }, position) => ({
      employee_no: `E${String(position + 1).padStart(4, '0')}`,
      ...employee,
    }))

  return {
    orgUnits: PLANS.map((plan) => plan.unit),
    employees,
    snapshots: buildSnapshots(employees, PLANS, MONTHS),
  }
}
