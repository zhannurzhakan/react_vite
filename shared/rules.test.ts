import { describe, expect, it } from 'vitest'
import { COMPA_WARNING_RATIO, TURNOVER_ALERT_PERCENT, compaSeverity, turnoverSeverity } from './rules.ts'

describe('демо-правила подсветки', () => {
  it('пороги заданы константами: 20 % и 0,9', () => {
    expect(TURNOVER_ALERT_PERCENT).toBe(20)
    expect(COMPA_WARNING_RATIO).toBe(0.9)
  })

  it('текучесть выше 20 % тревожная, ровно 20 % нет', () => {
    expect(turnoverSeverity(24.3)).toBe('danger')
    expect(turnoverSeverity(20.1)).toBe('danger')
    expect(turnoverSeverity(20)).toBe('ok')
    expect(turnoverSeverity(13.2)).toBe('ok')
    expect(turnoverSeverity(0)).toBe('ok')
  })

  it('compa-ratio ниже 0,9 требует внимания, ровно 0,9 нет', () => {
    expect(compaSeverity(0.85)).toBe('warning')
    expect(compaSeverity(0.89)).toBe('warning')
    expect(compaSeverity(0.9)).toBe('ok')
    expect(compaSeverity(0.97)).toBe('ok')
  })

  it('сравнение идёт по округлённому значению, как на экране', () => {
    expect(turnoverSeverity(20.04)).toBe('ok') // на экране «20,0 %»
    expect(turnoverSeverity(20.05)).toBe('danger') // на экране «20,1 %»
    expect(compaSeverity(0.8996)).toBe('ok') // на экране «0,90»
    expect(compaSeverity(0.8949)).toBe('warning') // на экране «0,89»
  })

  it('пустое значение не помечается', () => {
    expect(turnoverSeverity(null)).toBe('none')
    expect(compaSeverity(null)).toBe('none')
  })
})
