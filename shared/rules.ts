// Демо-правила подсветки тревожных значений. Это учебные пороги, а не нормы отрасли:
// их можно менять здесь, интерфейс и тесты берут значения отсюда (см. docs/design-system.md).

/** Добровольная текучесть выше этого значения (в процентах) считается тревожной. */
export const TURNOVER_ALERT_PERCENT = 20

/** Compa-Ratio ниже этого значения требует внимания: оклады заметно ниже середины вилки. */
export const COMPA_WARNING_RATIO = 0.9

export type Severity = 'ok' | 'warning' | 'danger' | 'none'

// Сравниваем с тем, что видит человек (1 знак для процентов, 2 для compa-ratio):
// иначе на экране «20,0 %» или «0,90» стояло бы с пометкой, а ровно на пороге её быть не должно.
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits

/** Текучесть: выше порога — «danger»; пустое значение — «none». */
export function turnoverSeverity(percent: number | null): Severity {
  if (percent === null) return 'none'
  return round(percent, 1) > TURNOVER_ALERT_PERCENT ? 'danger' : 'ok'
}

/** Compa-Ratio: ниже порога — «warning»; пустое значение — «none». */
export function compaSeverity(ratio: number | null): Severity {
  if (ratio === null) return 'none'
  return round(ratio, 2) < COMPA_WARNING_RATIO ? 'warning' : 'ok'
}
