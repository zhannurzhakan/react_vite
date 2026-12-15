import { COMPA_WARNING_RATIO, TURNOVER_ALERT_PERCENT, type Severity } from '../shared/rules.ts'
import { formatRatio } from './format.ts'

// Пояснения к подсветке (демо-правила из shared/rules.ts). Показываем и текстом, и знаком,
// чтобы тревожное значение отличалось не только цветом.
export const turnoverNote = (severity: Severity) =>
  severity === 'danger' ? `выше порога ${TURNOVER_ALERT_PERCENT} %` : null

export const compaNote = (severity: Severity) =>
  severity === 'warning' ? `ниже порога ${formatRatio(COMPA_WARNING_RATIO)}` : null

/** Знак у значения: ▲ выше порога, ▼ ниже порога. */
export const MARK: Record<Severity, string> = { danger: '▲', warning: '▼', ok: '', none: '' }
