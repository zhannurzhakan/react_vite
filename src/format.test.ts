import { describe, expect, it } from 'vitest'
import {
  changeInCount,
  changeInPercent,
  changeInRatio,
  formatDate,
  formatDayMonth,
  formatMoney,
  formatMoneyShort,
  formatMonth,
  formatNumber,
  formatPercent,
  formatRatio,
} from './format.ts'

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
    expect(formatDayMonth('2026-10-31')).toBe('31 окт')
  })
})

describe('изменение к предыдущему месяцу', () => {
  it('численность: знак и размер', () => {
    expect(changeInCount(170, 166)).toEqual({ mark: '▲', text: '+4' })
    expect(changeInCount(170, 171)).toEqual({ mark: '▼', text: '−1' })
    expect(changeInCount(170, 170)).toEqual({ mark: '=', text: 'без изменений' })
  })

  it('проценты: округление до десятых, ноль и пустые значения', () => {
    expect(plain(changeInPercent(105, 100)?.text ?? '')).toBe('+5,0 %')
    expect(changeInPercent(105, 100)?.mark).toBe('▲')
    expect(changeInPercent(95, 100)).toEqual({ mark: '▼', text: '−5,0 %' })
    expect(changeInPercent(100.01, 100)?.mark).toBe('=') // на экране 0,0
    expect(changeInPercent(100, 0)).toBeNull()
    expect(changeInPercent(null, 100)).toBeNull()
  })

  it('compa-ratio: пункты с двумя знаками', () => {
    expect(changeInRatio(0.97, 0.95)).toEqual({ mark: '▲', text: '+0,02' })
    expect(changeInRatio(0.85, 0.9)).toEqual({ mark: '▼', text: '−0,05' })
    expect(changeInRatio(0.971, 0.969)?.mark).toBe('=')
    expect(changeInRatio(null, 0.9)).toBeNull()
  })
})
