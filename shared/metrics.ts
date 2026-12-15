// Формулы метрик. Подробное описание и примеры: раздел «Метрики» в README.
import type { Employee } from './types.ts'

// ---------- Даты и периоды ----------

const pad = (value: number) => String(value).padStart(2, '0')

function parseMonth(month: string) {
  const [year, number] = month.split('-').map(Number)
  return { year, number }
}

export const monthStart = (month: string) => `${month}-01`

/** Последний календарный день месяца: '2028-02' → '2028-02-29'. */
export function monthEnd(month: string) {
  const { year, number } = parseMonth(month)
  return `${month}-${pad(new Date(Date.UTC(year, number, 0)).getUTCDate())}`
}

export function addMonths(month: string, delta: number) {
  const { year, number } = parseMonth(month)
  const index = year * 12 + (number - 1) + delta
  return `${Math.floor(index / 12)}-${pad((index % 12) + 1)}`
}

/** Месяцы периода по порядку, последний — endMonth. По умолчанию 12 месяцев. */
export function periodMonths(endMonth: string, length = 12) {
  return Array.from({ length }, (_, index) => addMonths(endMonth, index - length + 1))
}

const monthOf = (date: string) => date.slice(0, 7)

// ---------- Численность ----------

/**
 * Работает ли сотрудник на дату: принят не позже даты и не уволен до неё.
 * Уволенный ровно в эту дату ещё считается работающим (он отработал этот день).
 */
export function isEmployedOn(employee: Employee, date: string) {
  return employee.hire_date <= date && (employee.term_date === null || employee.term_date >= date)
}

export const employedOn = (employees: Employee[], date: string) =>
  employees.filter((employee) => isEmployedOn(employee, date))

/** Headcount на дату. */
export const headcountOn = (employees: Employee[], date: string) => employedOn(employees, date).length

/** Принятые в месяце. */
export const hiresIn = (employees: Employee[], month: string) =>
  employees.filter((employee) => monthOf(employee.hire_date) === month).length

/** Уволенные в месяце, любого типа. */
export const terminationsIn = (employees: Employee[], month: string) =>
  employees.filter((employee) => employee.term_date !== null && monthOf(employee.term_date) === month).length

// ---------- Деньги ----------

/** ФОТ на дату: сумма окладов работающих. Показывается отдельно от среднего оклада. */
export const fotOn = (employees: Employee[], date: string) =>
  employedOn(employees, date).reduce((sum, employee) => sum + employee.salary, 0)

/** Средний оклад работающих на дату; null, если работающих нет. */
export function averageSalaryOn(employees: Employee[], date: string) {
  const working = employedOn(employees, date)
  if (working.length === 0) return null
  return working.reduce((sum, employee) => sum + employee.salary, 0) / working.length
}

/**
 * Compa-Ratio: среднее salary / salary_mid по работающим на дату.
 * Сотрудники с salary_mid = 0 пропускаются (деление на ноль). Если считать нечего, null.
 */
export function compaRatioOn(employees: Employee[], date: string) {
  const ratios = employedOn(employees, date)
    .filter((employee) => employee.salary_mid > 0)
    .map((employee) => employee.salary / employee.salary_mid)
  if (ratios.length === 0) return null
  return ratios.reduce((sum, ratio) => sum + ratio, 0) / ratios.length
}

// ---------- Текучесть ----------

/** Добровольные увольнения за период: от первого дня первого месяца до последнего дня последнего. */
export function voluntaryTerminationsIn(employees: Employee[], months: string[]) {
  const from = monthStart(months[0])
  const to = monthEnd(months[months.length - 1])
  return employees.filter(
    (employee) =>
      employee.term_type === 'voluntary' &&
      employee.term_date !== null &&
      employee.term_date >= from &&
      employee.term_date <= to,
  ).length
}

/** Средняя численность за период: среднее из численностей на конец каждого месяца. */
export function averageHeadcount(monthEndHeadcounts: number[]) {
  if (monthEndHeadcounts.length === 0) return 0
  return monthEndHeadcounts.reduce((sum, value) => sum + value, 0) / monthEndHeadcounts.length
}

/** Voluntary Turnover, %: добровольные увольнения / средняя численность × 100. null, если численность 0. */
export function voluntaryTurnover(voluntaryTerminations: number, averageHeadcountValue: number) {
  if (averageHeadcountValue <= 0) return null
  return (voluntaryTerminations / averageHeadcountValue) * 100
}

// ---------- Срез месяца ----------

/** Срез сотрудников на конец месяца: тот же расчёт использует генератор для monthly_snapshots. */
export function monthSnapshot(employees: Employee[], month: string) {
  const end = monthEnd(month)
  return {
    headcount: headcountOn(employees, end),
    hires: hiresIn(employees, month),
    terminations: terminationsIn(employees, month),
    fot: fotOn(employees, end),
  }
}
