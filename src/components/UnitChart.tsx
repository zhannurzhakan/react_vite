import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, ReferenceLine, XAxis, YAxis } from 'recharts'
import type { SummaryResponse, UnitSummary } from '../../shared/api.ts'
import { COMPA_WARNING_RATIO, TURNOVER_ALERT_PERCENT, compaSeverity, turnoverSeverity, type Severity } from '../../shared/rules.ts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatNumber, formatPercent, formatRatio } from '../format.ts'
import { MARK } from '../severity.ts'

type MetricKey = 'voluntaryTurnover' | 'headcount' | 'compaRatio'

interface MetricView {
  label: string
  format: (value: number | null) => string
  severity: (value: number | null) => Severity
  /** Границы оси по значениям; `null` — как посчитает график (от нуля). */
  domain: (max: number) => [number, number]
  /** Деления оси (по значениям); без них график выберет сам. */
  ticks?: (max: number) => number[]
  /** Короткая подпись деления оси. */
  axis: (value: number) => string
  /** Откуда растут столбцы: у compa-ratio от 1,00 (середина вилки), у остальных от нуля.
   *  Свойство baseValue у графика эту задачу не решило, поэтому рисуем отклонение от базовой линии. */
  baseline: number
}

const METRICS: Record<MetricKey, MetricView> = {
  voluntaryTurnover: {
    label: 'Текучесть, %',
    format: formatPercent,
    severity: turnoverSeverity,
    // Ось всегда доходит дальше порога, чтобы линия порога была видна.
    domain: (max) => [0, Math.max(30, Math.ceil((max * 1.2) / 10) * 10)],
    ticks: (max) => Array.from({ length: Math.max(30, Math.ceil((max * 1.2) / 10) * 10) / 10 + 1 }, (_, i) => i * 10),
    axis: (value) => `${value} %`,
    baseline: 0,
  },
  headcount: {
    label: 'Численность',
    format: formatNumber,
    severity: () => 'none',
    domain: (max) => [0, Math.ceil((max * 1.15) / 10) * 10],
    axis: formatNumber,
    baseline: 0,
  },
  compaRatio: {
    label: 'Compa-Ratio',
    format: formatRatio,
    severity: compaSeverity,
    // Шкала вокруг 1,00: столбец влево означает «оклады ниже середины вилки», вправо — выше.
    // С нуля все значения выглядели бы почти одинаково.
    domain: () => [0.7, 1.2],
    ticks: () => [0.7, 0.8, 0.9, 1, 1.1, 1.2],
    axis: formatRatio,
    baseline: 1,
  },
}

// В config только подписи, без color и theme. Иначе shadcn chart вставит встроенный <style>,
// а политика CSP (public/_headers) запрещает его без 'unsafe-inline'. Цвета заданы в Bar и Cell
// через переменные темы, они работают в светлой и тёмной теме.
const config = { value: { label: 'Значение' } } satisfies ChartConfig

const FILL: Record<Severity, string> = {
  danger: 'var(--danger)',
  warning: 'var(--warning)',
  ok: 'var(--brand)',
  none: 'var(--brand)',
}

const valueOf = (unit: UnitSummary, metric: MetricKey) => unit[metric] ?? 0
// Без анимации для тех, кто отключил её в системе.
const REDUCED_MOTION = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
const round2 = (value: number) => Math.round(value * 100) / 100

interface LabelProps {
  x?: number | string
  y?: number | string
  width?: number | string
  height?: number | string
  index?: number
}

export function UnitChart({ data }: { data: SummaryResponse }) {
  const [metric, setMetric] = useState<MetricKey>('voluntaryTurnover')
  const view = METRICS[metric]
  const rows = data.byUnit.map((unit) => {
    const value = valueOf(unit, metric)
    // Столбец рисуется как отклонение от базовой линии (у compa-ratio от 1,00), подпись берёт value.
    return { id: unit.id, name: unit.name, value, shift: value - view.baseline, severity: view.severity(unit[metric]) }
  })
  const selectedId = data.selected.unitId
  const maxValue = Math.max(...rows.map((row) => row.value))
  const [min, max] = view.domain(maxValue)
  // Ось и линии порогов тоже в отклонениях; подписи оси возвращают настоящее значение.
  const shifted = (value: number) => round2(value - view.baseline)
  const actual = (shift: number) => round2(shift + view.baseline)

  // Подпись у конца столбца: справа от него, а если столбец растёт влево от базовой линии, то слева.
  function renderLabel({ x = 0, y = 0, width = 0, height = 0, index = 0 }: LabelProps) {
    const row = rows[index]
    if (!row) return null
    const left = Number(width) < 0
    const edge = Number(x) + Number(width) // у столбца влево ширина отрицательная, конец получается левее
    return (
      <text
        x={edge + (left ? -6 : 6)}
        y={Number(y) + Number(height) / 2}
        dy="0.35em"
        textAnchor={left ? 'end' : 'start'}
        className="fill-foreground text-xs tabular-nums"
      >
        {/* Не только цвет: у тревожных значений ещё знак, см. подпись под графиком. */}
        {MARK[row.severity] && `${MARK[row.severity]} `}
        {view.format(row.value)}
      </text>
    )
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>По подразделениям</h2>
        </CardTitle>
        <CardDescription>{view.label}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <ToggleGroup
          type="single"
          variant="outline"
          spacing={2}
          aria-label="Показатель графика"
          value={metric}
          onValueChange={(value) => {
            // Повторное нажатие на выбранный показатель не снимает выбор.
            if (value) setMetric(value as MetricKey)
          }}
          className="flex-wrap"
        >
          {(Object.keys(METRICS) as MetricKey[]).map((key) => (
            <ToggleGroupItem key={key} value={key} className="h-11 px-3 md:h-9">
              {METRICS[key].label}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        <ChartContainer config={config} className="h-[300px] w-full">
          <BarChart
            accessibilityLayer
            data={rows}
            layout="vertical"
            margin={{ top: 20, left: 0, right: 56, bottom: 0 }}
          >
            <CartesianGrid horizontal={false} />
            <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} width={112} />
            <XAxis
              type="number"
              domain={[shifted(min), shifted(max)]}
              ticks={view.ticks?.(maxValue).map(shifted)}
              tickFormatter={(value: number) => view.axis(actual(value))}
              tickLine={false}
              axisLine={false}
              allowDataOverflow
            />
            {metric === 'voluntaryTurnover' && (
              <ReferenceLine
                x={shifted(TURNOVER_ALERT_PERCENT)}
                stroke="var(--danger)"
                strokeDasharray="4 3"
                label={{ value: `порог ${TURNOVER_ALERT_PERCENT} %`, position: 'top', fill: 'var(--danger)', fontSize: 11 }}
              />
            )}
            {metric === 'compaRatio' && (
              <>
                <ReferenceLine
                  x={shifted(1)}
                  stroke="var(--muted-foreground)"
                  label={{ value: '1,00', position: 'top', fill: 'var(--muted-foreground)', fontSize: 11 }}
                />
                <ReferenceLine
                  x={shifted(COMPA_WARNING_RATIO)}
                  stroke="var(--warning)"
                  strokeDasharray="4 3"
                  label={{ value: `порог ${formatRatio(COMPA_WARNING_RATIO)}`, position: 'top', fill: 'var(--warning)', fontSize: 11 }}
                />
              </>
            )}
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent hideLabel formatter={(value) => view.format(actual(Number(value)))} />}
            />
            {/* minPointSize: нулевое значение остаётся видимой тонкой полоской с подписью. */}
            <Bar dataKey="shift" radius={4} minPointSize={2} isAnimationActive={!REDUCED_MOTION} animationDuration={500}>
              {rows.map((row) => (
                <Cell
                  key={row.id}
                  fill={FILL[row.severity]}
                  // Выбранное подразделение яркое, остальные бледнее, но тревожный цвет не теряют.
                  fillOpacity={selectedId === null || row.id === selectedId ? 1 : 0.4}
                />
              ))}
              <LabelList dataKey="shift" content={renderLabel} />
            </Bar>
          </BarChart>
        </ChartContainer>

        <p className="min-h-5 text-xs text-muted-foreground">
          {metric === 'voluntaryTurnover' && `▲ выше порога ${TURNOVER_ALERT_PERCENT} % (демо-правило)`}
          {metric === 'compaRatio' && `▼ ниже порога ${formatRatio(COMPA_WARNING_RATIO)} (демо-правило); столбец влево — оклады ниже середины вилки`}
          {metric === 'headcount' && 'Численность на конец периода'}
        </p>
      </CardContent>
    </Card>
  )
}
