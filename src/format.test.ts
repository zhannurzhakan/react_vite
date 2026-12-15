import { describe, expect, it } from 'vitest'
import { formatDate, formatMoney, formatMoneyShort, formatMonth, formatNumber, formatPercent, formatRatio } from './format.ts'

// Intl ставит неразрывные пробелы; для сравнения приводим их к обычным.
const plain = (text: string) => text.replace(/\s/g, ' ')

describe('форматирование', () => {
  it('числа и деньги с разделителем тысяч', () => {
    expect(plain(formatNumber(1234567))).toBe('1 234 567')
    expect(plain(formatMoney(208535.29))).toBe('208 535 ₸')
  })

  it('суммы от миллиона сокращаются', () => {
    expect(plain(formatMoneyShort(35_451_000))).toBe('35,5 млн ₸')
    expect(plain(formatMoneyShort(950_000))).toBe('950 000 ₸')
  })

  it('проценты и compa-ratio', () => {
    expect(plain(formatPercent(13.2057))).toBe('13,2 %')
    expect(formatRatio(0.97114)).toBe('0,97')
    expect(formatRatio(1)).toBe('1,00')
  })

  it('пустое значение показывается тире', () => {
    expect([formatNumber(null), formatMoney(null), formatMoneyShort(null), formatPercent(null), formatRatio(null)]).toEqual([
      '—', '—', '—', '—', '—',
    ])
  })

  it('месяц и дата', () => {
    expect(formatMonth('2025-12')).toBe('дек 2025')
    expect(formatDate('2026-11-30')).toBe('30 ноября 2026')
  })
})
