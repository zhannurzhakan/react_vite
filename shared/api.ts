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

/** Метрики на конец предыдущего месяца: для динамики в карточках. Текучесть сюда не входит:
 *  её считают за 12 месяцев, а данных за год до начала периода нет. */
export type PreviousMetrics = Pick<UnitMetrics, 'headcount' | 'averageSalary' | 'fot' | 'compaRatio'>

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
  /** То же на последний день предыдущего месяца (для выбранного подразделения или компании). */
  previous: { asOf: string; metrics: PreviousMetrics }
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

/** Одна запись журнала консультанта: какую функцию попросила модель и что вернул код. */
export interface ConsultantCall {
  name: string
  /** Аргументы JSON-строкой: ровно те, что ушли обратно модели (`{}`, если от неё пришла ерунда). */
  arguments: string
  ok: boolean
  /** Сколько подразделений вернул код; null, если функция не выполнялась или подразделений не возвращает (get_time). */
  units: number | null
  error: string | null
}

/**
 * Черновик заявки на повышение окладов, который подготовила функция prepare_raise. Заявки это ещё нет:
 * она создаётся только отдельным запросом «Подтвердить», и сумму сервер тогда считает заново.
 */
export interface RaiseDraft {
  unit: string
  /** Целое число процентов, 1–20. */
  percent: number
  /** ФОТ подразделения в месяц, ₸. */
  payrollPerMonth: number
  /** Добавка к ФОТ в месяц, ₸ (округлено до тенге). */
  costPerMonth: number
  costPerYear: number
}

/** Ответ на «Подтвердить». Заявка демонстрационная и нигде не хранится. */
export interface RaiseRequestResponse {
  ok: true
  demo: true
  /** Номер для показа на сайте, например RZ-483920. */
  number: string
  /** Подразделение, процент и суммы, как их заново посчитал сервер. */
  draft: RaiseDraft
}

export interface ConsultantResponse {
  answer: string
  /** Пусто, если модель не вызывала функцию. */
  calls: ConsultantCall[]
  /** Черновики заявок из этого ответа; поля нет, если модель их не готовила. */
  drafts?: RaiseDraft[]
  memory: {
    /** false: идентификатора нет или база памяти недоступна, этот вопрос не запомнен и прошлых модель не видела. */
    enabled: boolean
    /** Сколько прежних вопросов было у пользователя до этого. */
    earlier: number
  }
}

/** Один вопрос и ответ из памяти консультанта. */
export interface ConsultantExchange {
  id: number
  /** UTC, ISO 8601. */
  createdAt: string
  question: string
  answer: string
  calls: ConsultantCall[]
}

export interface ConsultantHistoryResponse {
  /** Сколько всего обменов запомнено. */
  total: number
  /** Последние, от старых к новым. */
  messages: ConsultantExchange[]
}

export interface ApiError {
  error: string
}
