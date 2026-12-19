// Форматирование чисел и дат для интерфейса (русская локаль). Пустое значение показываем тире.
const integer = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })
const oneDecimal = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })
const twoDecimals = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

const DASH = '—'
const MONTHS_SHORT = ['янв', 'фев', 'мар', 'апр', 'май', 'июн', 'июл', 'авг', 'сен', 'окт', 'ноя', 'дек']
const MONTHS_GENITIVE = [
  'января', 'февраля', 'марта', 'апреля', 'мая', 'июня',
  'июля', 'августа', 'сентября', 'октября', 'ноября', 'декабря',
]

export const formatNumber = (value: number | null) => (value === null ? DASH : integer.format(value))

export const formatMoney = (value: number | null) => (value === null ? DASH : `${integer.format(value)} ₸`)

/** Суммы от миллиона сокращаем: 35 451 000 → «35,5 млн ₸». */
export function formatMoneyShort(value: number | null) {
  if (value === null) return DASH
  return Math.abs(value) >= 1_000_000 ? `${oneDecimal.format(value / 1_000_000)} млн ₸` : formatMoney(value)
}

/** Число с одним знаком после запятой без единицы: «7,3». */
export const formatDecimal = (value: number | null) => (value === null ? DASH : oneDecimal.format(value))

export const formatPercent = (value: number | null) => (value === null ? DASH : `${oneDecimal.format(value)} %`)

export const formatRatio = (value: number | null) => (value === null ? DASH : twoDecimals.format(value))

/** '2025-12' → 'дек 2025'. */
export function formatMonth(month: string) {
  const [year, number] = month.split('-').map(Number)
  return `${MONTHS_SHORT[number - 1]} ${year}`
}

/** '2026-10-31' → '31 окт'. */
export function formatDayMonth(date: string) {
  const [, month, day] = date.split('-').map(Number)
  return `${day} ${MONTHS_SHORT[month - 1]}`
}

/** '2026-11-30' → '30 ноября 2026'. */
export function formatDate(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return `${day} ${MONTHS_GENITIVE[month - 1]} ${year}`
}

const MINUS = '−' // настоящий минус, а не дефис: ровнее выглядит рядом с цифрами

const signed = (formatter: Intl.NumberFormat, value: number) =>
  `${value > 0 ? '+' : value < 0 ? MINUS : ''}${formatter.format(Math.abs(value))}`

export interface Change {
  /** Знак для глаза: ▲ рост, ▼ снижение, = без изменений. */
  mark: '▲' | '▼' | '='
  /** Размер изменения со знаком: «+4», «−1,2 %». */
  text: string
}

// Изменение считается по тому, что видно на экране: если после округления разницы нет, то «без изменений».
function change(diff: number, round: (value: number) => number, formatter: Intl.NumberFormat, unit = ''): Change {
  const shown = round(diff)
  if (shown === 0) return { mark: '=', text: 'без изменений' }
  return { mark: shown > 0 ? '▲' : '▼', text: signed(formatter, shown) + unit }
}

const percentFormat = new Intl.NumberFormat('ru-RU', { minimumFractionDigits: 1, maximumFractionDigits: 1 })

/** Изменение численности, человек. */
export const changeInCount = (current: number, previous: number): Change =>
  change(current - previous, Math.round, integer)

/** Изменение в процентах от прежнего значения (оклад, ФОТ). Пусто, если прежнего нет или оно 0. */
export function changeInPercent(current: number | null, previous: number | null): Change | null {
  if (current === null || previous === null || previous === 0) return null
  return change(((current - previous) / previous) * 100, (v) => Math.round(v * 10) / 10, percentFormat, ' %')
}

/** Изменение compa-ratio в пунктах (0,02 = два сотых). */
export function changeInRatio(current: number | null, previous: number | null): Change | null {
  if (current === null || previous === null) return null
  return change(current - previous, (v) => Math.round(v * 100) / 100, twoDecimals)
}
