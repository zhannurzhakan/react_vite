const number = new Intl.NumberFormat('ru-RU')

export function formatPrice(value: number) {
  return `${number.format(value)} ₸`
}
