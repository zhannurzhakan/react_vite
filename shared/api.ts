// Форма ответов API; общая для Worker и сайта.
export interface UnitMetrics {
  /** Численность на последний день периода. */
  headcount: number
  /** Добровольная текучесть за период, %; null, если считать не из чего. */
  voluntaryTurnover: number | null
  /** Средний оклад работающих на конец периода, ₸. ФОТ показывается отдельно. */
  averageSalary: number | null
  /** ФОТ на конец периода: сумма окладов работающих, ₸. */
  fot: number
  compaRatio: number | null
}

export interface UnitSummary extends UnitMetrics {
  id: number
  name: string
}

export interface SummaryResponse {
  period: {
    /** Первый и последний месяцы периода, 'YYYY-MM'. */
    from: string
    to: string
    months: number
    /** Дата, на которую считаются численность, оклады и compa-ratio. */
    asOf: string
  }
  /** Метрики для карточек: выбранное подразделение или вся компания. */
  selected: { unitId: number | null; name: string; metrics: UnitMetrics }
  /** Строки таблицы и точки графика. */
  byUnit: UnitSummary[]
  total: UnitMetrics
}

export interface ReseedResponse {
  ok: true
  seed: number
  employees: number
  snapshots: number
}

export interface ApiError {
  error: string
}
