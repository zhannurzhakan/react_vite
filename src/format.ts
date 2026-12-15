const number = new Intl.NumberFormat('ru-RU')

export function formatMoney(value: number) {
  return `${number.format(Math.round(value))} ₸`
}
