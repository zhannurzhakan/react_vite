import { describe, expect, it } from 'vitest'
import {
  averageHeadcount,
  compaRatioOn,
  monthEnd,
  voluntaryTerminationsIn,
  voluntaryTurnover,
} from '../../shared/metrics.ts'
import { GRADES, MIN_WAGE, type Employee } from '../../shared/types.ts'
import { DEFAULT_SEED, generateDataset, MONTHS, PERIOD_END } from './generate.ts'

const SEEDS = [1, 7, 42, DEFAULT_SEED, 123_456];
const UNIT = { aircrew: 1, ground: 2, mro: 3, commercial: 4, backOffice: 5 }

const unitOf = (employees: Employee[], id: number) => employees.filter((employee) => employee.unit_id === id)

describe('генератор: воспроизводимость и объём', () => {
  it('одинаковый seed даёт одинаковые данные, разный — разные', () => {
    expect(generateDataset(42)).toEqual(generateDataset(42))
    expect(generateDataset(1).employees).not.toEqual(generateDataset(2).employees)
  })

  it('около 200 сотрудников, 5 подразделений, 12 месяцев', () => {
    for (const seed of SEEDS) {
      const data = generateDataset(seed)
      expect(data.employees).toHaveLength(200)
      expect(data.orgUnits.map((unit) => unit.name)).toEqual([
        'Бортпроводники',
        'Наземная служба',
        'ТОиР',
        'Коммерция',
        'Бэк-офис',
      ])
      expect(data.snapshots).toHaveLength(12 * 5)
      expect(MONTHS).toHaveLength(12)
      expect(MONTHS[11]).toBe(PERIOD_END)
    }
  })

  it('номера уникальны, оклады не ниже МЗП и внутри вилки, грейды из G1–G5', () => {
    for (const seed of SEEDS) {
      const { employees } = generateDataset(seed)
      expect(new Set(employees.map((employee) => employee.employee_no)).size).toBe(employees.length)
      for (const employee of employees) {
        expect(employee.salary).toBeGreaterThanOrEqual(MIN_WAGE)
        expect(employee.salary_min).toBeLessThanOrEqual(employee.salary)
        expect(employee.salary).toBeLessThanOrEqual(employee.salary_max)
        expect(GRADES).toContain(employee.grade)
        // Тип увольнения и дата согласованы, уволен не раньше, чем принят.
        expect(employee.term_date === null).toBe(employee.term_type === 'none')
        if (employee.term_date) expect(employee.term_date >= employee.hire_date).toBe(true)
      }
    }
  })

  it('часть сотрудников уволена, часть остаётся', () => {
    const { employees } = generateDataset(DEFAULT_SEED)
    const left = employees.filter((employee) => employee.term_date !== null)
    expect(left.length).toBeGreaterThan(0)
    expect(left.length).toBeLessThan(employees.length)
  })
})

describe('генератор: перекосы', () => {
  it('текучесть в Наземной службе примерно вдвое выше, чем в других подразделениях с увольнениями', () => {
    for (const seed of SEEDS) {
      const { employees, snapshots } = generateDataset(seed)
      const turnover = (unitId: number) =>
        voluntaryTurnover(
          voluntaryTerminationsIn(unitOf(employees, unitId), MONTHS),
          averageHeadcount(snapshots.filter((s) => s.unit_id === unitId).map((s) => s.headcount)),
        ) as number
      const others = [UNIT.aircrew, UNIT.mro, UNIT.backOffice].map(turnover)
      const ratio = turnover(UNIT.ground) / (others.reduce((a, b) => a + b, 0) / others.length)
      expect(ratio).toBeGreaterThan(1.6)
      expect(ratio).toBeLessThan(2.6)
    }
  })

  it('в ТОиР compa-ratio около 0,85, в других подразделениях около 1', () => {
    for (const seed of SEEDS) {
      const { employees } = generateDataset(seed)
      const end = monthEnd(PERIOD_END)
      expect(compaRatioOn(unitOf(employees, UNIT.mro), end)).toBeGreaterThan(0.83)
      expect(compaRatioOn(unitOf(employees, UNIT.mro), end)).toBeLessThan(0.87)
      const rest = employees.filter((employee) => employee.unit_id !== UNIT.mro)
      expect(compaRatioOn(rest, end)).toBeGreaterThan(0.95)
      expect(compaRatioOn(rest, end)).toBeLessThan(1.05)
    }
  })

  it('в одном подразделении бюджет ФОТ ниже факта, в остальных выше', () => {
    const { snapshots } = generateDataset(DEFAULT_SEED)
    const below = new Set(snapshots.filter((s) => s.budget_fot < s.fot).map((s) => s.unit_id))
    expect([...below]).toEqual([UNIT.backOffice])
    expect(snapshots.filter((s) => s.unit_id !== UNIT.backOffice).every((s) => s.budget_fot > s.fot)).toBe(true)
  })
})

describe('генератор: граничные случаи', () => {
  it('3 человека пришли и уволились в одном месяце', () => {
    for (const seed of SEEDS) {
      const { employees } = generateDataset(seed)
      const same = employees.filter((e) => e.term_date !== null && e.hire_date.slice(0, 7) === e.term_date.slice(0, 7))
      expect(same).toHaveLength(3)
    }
  })

  it('5 окладов равны salary_min, 5 равны salary_max', () => {
    for (const seed of SEEDS) {
      const { employees } = generateDataset(seed)
      expect(employees.filter((e) => e.salary === e.salary_min)).toHaveLength(5)
      expect(employees.filter((e) => e.salary === e.salary_max)).toHaveLength(5)
    }
  })

  it('одно подразделение без увольнений', () => {
    for (const seed of SEEDS) {
      const { employees } = generateDataset(seed)
      const without = [UNIT.aircrew, UNIT.ground, UNIT.mro, UNIT.commercial, UNIT.backOffice].filter(
        (id) => unitOf(employees, id).every((e) => e.term_date === null),
      )
      expect(without).toEqual([UNIT.commercial])
    }
  })
})

describe('генератор: срезы совпадают с подсчётом по сотрудникам', () => {
  it('численность, приёмы, увольнения и ФОТ в каждом срезе пересчитаны напрямую', () => {
    for (const seed of SEEDS) {
      const { employees, snapshots } = generateDataset(seed)
      for (const snapshot of snapshots) {
        const own = unitOf(employees, snapshot.unit_id)
        const end = monthEnd(snapshot.month)
        const working = own.filter((e) => e.hire_date <= end && (e.term_date === null || e.term_date >= end))
        expect(snapshot.headcount).toBe(working.length)
        expect(snapshot.fot).toBe(working.reduce((sum, e) => sum + e.salary, 0))
        expect(snapshot.hires).toBe(own.filter((e) => e.hire_date.startsWith(snapshot.month)).length)
        expect(snapshot.terminations).toBe(own.filter((e) => e.term_date?.startsWith(snapshot.month)).length)
      }
    }
  })
})
