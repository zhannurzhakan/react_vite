// Типы данных HR-аналитики; общие для генератора, Worker и сайта.
export const GRADES = ['G1', 'G2', 'G3', 'G4', 'G5'] as const
export type Grade = (typeof GRADES)[number]

export type TermType = 'voluntary' | 'involuntary' | 'none'

/** Минимальная заработная плата в Казахстане для демо, тенге. */
export const MIN_WAGE = 85_000

export interface OrgUnit {
  id: number
  name: string
}

// Даты хранятся строками ISO 'YYYY-MM-DD', месяцы 'YYYY-MM': строки сравниваются как даты.
export interface Employee {
  employee_no: string
  unit_id: number
  grade: Grade
  position: string
  hire_date: string
  /** Дата увольнения; null, пока человек работает. */
  term_date: string | null
  term_type: TermType
  salary: number
  salary_min: number
  salary_mid: number
  salary_max: number
}

export interface Snapshot {
  month: string
  unit_id: number
  headcount: number
  hires: number
  terminations: number
  fot: number
  budget_fot: number
}

/** Названия подразделений. Совпадают с org_units в базе (это проверяет worker/consultant.test.ts). */
export const UNIT_NAMES = ['Бортпроводники', 'Наземная служба', 'ТОиР', 'Коммерция', 'Бэк-офис'] as const

/** Заявка на повышение окладов (функция prepare_raise): на сколько процентов можно поднять, целое число. */
export const MIN_RAISE_PERCENT = 1
export const MAX_RAISE_PERCENT = 20
/** ДЗ 17: где compa-ratio подразделения (как на дашборде, 2 знака) не ниже этого, повышение в заявке ограничено. */
export const RAISE_CAP_COMPA = 1
export const RAISE_CAP_PERCENT = 5

/** Самый длинный вопрос консультанту, в символах. */
export const CONSULTANT_MAX_QUESTION = 500
