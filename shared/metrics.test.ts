import { describe, expect, it } from 'vitest'
import {
  addMonths,
  averageHeadcount,
  averageSalaryOn,
  compaRatioOn,
  fotOn,
  headcountOn,
  monthEnd,
  monthSnapshot,
  periodMonths,
  voluntaryTerminationsIn,
  voluntaryTurnover,
} from './metrics.ts'
import type { Employee } from './types.ts'

let counter = 0
function emp(overrides: Partial<Employee> = {}): Employee {
  counter += 1
  return {
    employee_no: `E${counter}`,
    unit_id: 1,
    grade: 'G2',
    position: 'Специалист',
    hire_date: '2025-01-01',
    term_date: null,
    term_type: 'none',
    salary: 200_000,
    salary_min: 150_000,
    salary_mid: 200_000,
    salary_max: 250_000,
    ...overrides,
  }
}

const left = (term_date: string, term_type: 'voluntary' | 'involuntary' = 'voluntary') => ({ term_date, term_type })

describe('даты и периоды', () => {
  it('последний день месяца, в том числе февраль високосного года', () => {
    expect(monthEnd('2026-02')).toBe('2026-02-28')
    expect(monthEnd('2028-02')).toBe('2028-02-29')
    expect(monthEnd('2026-12')).toBe('2026-12-31')
  })

  it('сдвиг месяцев через границу года', () => {
    expect(addMonths('2026-01', -1)).toBe('2025-12')
    expect(addMonths('2025-11', 3)).toBe('2026-02')
  })

  it('период по умолчанию — 12 месяцев, последний месяц включён', () => {
    const months = periodMonths('2026-11')
    expect(months).toHaveLength(12)
    expect(months[0]).toBe('2025-12')
    expect(months[11]).toBe('2026-11')
  })
})

describe('Headcount на дату', () => {
  it('принят не позже даты и не уволен до неё', () => {
    const employees = [
      emp({ hire_date: '2026-03-10' }), // принят в этот день: считается
      emp({ hire_date: '2026-03-11' }), // принят позже: нет
      emp({ hire_date: '2025-01-01', ...left('2026-03-09') }), // уволен до даты: нет
      emp({ hire_date: '2025-01-01', ...left('2026-03-10') }), // уволен в этот день: ещё считается
      emp({ hire_date: '2025-01-01' }), // не уволен: считается
    ]
    expect(headcountOn(employees, '2026-03-10')).toBe(3)
  })

  it('пустой список даёт 0', () => {
    expect(headcountOn([], '2026-03-10')).toBe(0)
  })
})

describe('Срез на конец месяца: пришедшие и ушедшие', () => {
  it('пришёл и ушёл в одном месяце: в приёмах и увольнениях есть, в численности на конец месяца нет', () => {
    const employees = [emp({ hire_date: '2026-03-03', ...left('2026-03-20') })]
    expect(monthSnapshot(employees, '2026-03')).toMatchObject({ headcount: 0, hires: 1, terminations: 1 })
  })

  it('уволен в последний день месяца: входит в численность на конец этого месяца', () => {
    const employees = [emp({ ...left('2026-03-31') })]
    expect(monthSnapshot(employees, '2026-03')).toMatchObject({ headcount: 1, terminations: 1 })
    expect(monthSnapshot(employees, '2026-04')).toMatchObject({ headcount: 0, terminations: 0 })
  })

  it('увольнения учитываются любого типа, ФОТ считается по работающим на конец месяца', () => {
    const employees = [
      emp({ salary: 100_000 }),
      emp({ salary: 300_000, ...left('2026-03-15', 'involuntary') }),
      emp({ salary: 50_000, hire_date: '2026-03-02' }),
    ]
    expect(monthSnapshot(employees, '2026-03')).toEqual({ headcount: 2, hires: 1, terminations: 1, fot: 150_000 })
  })
})

describe('Voluntary Turnover', () => {
  it('добровольные за период / средняя численность × 100', () => {
    expect(voluntaryTurnover(12, 100)).toBe(12)
    expect(voluntaryTurnover(3, 40)).toBeCloseTo(7.5)
  })

  it('средняя численность — среднее из численностей на конец месяцев', () => {
    expect(averageHeadcount([100, 110, 90])).toBe(100)
    expect(averageHeadcount([])).toBe(0)
  })

  it('нулевая численность даёт null, а не деление на ноль', () => {
    expect(voluntaryTurnover(5, 0)).toBeNull()
  })

  it('считает только добровольные увольнения внутри периода', () => {
    const months = periodMonths('2026-11')
    const employees = [
      emp(left('2025-12-01')), // первый день периода: входит
      emp(left('2026-11-30')), // последний день периода: входит
      emp(left('2025-11-30')), // накануне периода: нет
      emp(left('2026-12-01')), // после периода: нет
      emp(left('2026-05-10', 'involuntary')), // недобровольное: нет
      emp(), // работает: нет
    ]
    expect(voluntaryTerminationsIn(employees, months)).toBe(2)
  })
})

describe('Average Salary и ФОТ', () => {
  const employees = [
    emp({ salary: 100_000 }),
    emp({ salary: 300_000 }),
    emp({ salary: 900_000, ...left('2026-02-01') }), // уже уволен на конец периода
  ]

  it('средний оклад работающих на конец периода, без уволенных', () => {
    expect(averageSalaryOn(employees, '2026-11-30')).toBe(200_000)
  })

  it('ФОТ — отдельная сумма окладов работающих', () => {
    expect(fotOn(employees, '2026-11-30')).toBe(400_000)
  })

  it('если никто не работает, средний оклад null', () => {
    expect(averageSalaryOn([], '2026-11-30')).toBeNull()
  })
})

describe('Compa-Ratio', () => {
  it('среднее salary / salary_mid по работающим', () => {
    const employees = [
      emp({ salary: 170_000, salary_mid: 200_000 }), // 0.85
      emp({ salary: 230_000, salary_mid: 200_000 }), // 1.15
      emp({ salary: 999_000, salary_mid: 1, ...left('2026-01-01') }), // уволен: не учитывается
    ]
    expect(compaRatioOn(employees, '2026-11-30')).toBeCloseTo(1)
  })

  it('salary_mid = 0 пропускается и не роняет расчёт', () => {
    const employees = [emp({ salary: 100_000, salary_mid: 0 }), emp({ salary: 180_000, salary_mid: 200_000 })]
    expect(compaRatioOn(employees, '2026-11-30')).toBeCloseTo(0.9)
  })

  it('если считать нечего, возвращает null', () => {
    expect(compaRatioOn([emp({ salary_mid: 0 })], '2026-11-30')).toBeNull()
    expect(compaRatioOn([], '2026-11-30')).toBeNull()
  })
})
