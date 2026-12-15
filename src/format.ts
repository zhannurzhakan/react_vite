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

export const formatPercent = (value: number | null) => (value === null ? DASH : `${oneDecimal.format(value)} %`)

export const formatRatio = (value: number | null) => (value === null ? DASH : twoDecimals.format(value))

/** '2025-12' → 'дек 2025'. */
export function formatMonth(month: string) {
  const [year, number] = month.split('-').map(Number)
  return `${MONTHS_SHORT[number - 1]} ${year}`
}

/** '2026-11-30' → '30 ноября 2026'. */
export function formatDate(date: string) {
  const [year, month, day] = date.split('-').map(Number)
  return `${day} ${MONTHS_GENITIVE[month - 1]} ${year}`
}
