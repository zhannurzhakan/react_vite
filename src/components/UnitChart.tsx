import { useState } from 'react'
import { Bar, BarChart, CartesianGrid, Cell, LabelList, XAxis, YAxis } from 'recharts'
import type { SummaryResponse, UnitSummary } from '../../shared/api.ts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ChartContainer, ChartTooltip, ChartTooltipContent, type ChartConfig } from '@/components/ui/chart'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { formatNumber, formatPercent, formatRatio } from '../format.ts'

type MetricKey = 'voluntaryTurnover' | 'headcount' | 'compaRatio'

const METRICS: Record<MetricKey, { label: string; format: (value: number | null) => string }> = {
  voluntaryTurnover: { label: 'Текучесть, %', format: formatPercent },
  headcount: { label: 'Численность', format: formatNumber },
  compaRatio: { label: 'Compa-Ratio', format: formatRatio },
}

// В config только подписи, без color и theme. Иначе shadcn chart вставит встроенный <style>,
// а политика CSP (public/_headers) запрещает его без 'unsafe-inline'. Цвета заданы в Bar и Cell
// через переменные темы, они работают в светлой и тёмной теме.
const config = { value: { label: 'Значение' } } satisfies ChartConfig

const valueOf = (unit: UnitSummary, metric: MetricKey) => unit[metric] ?? 0

export function UnitChart({ data }: { data: SummaryResponse }) {
  const [metric, setMetric] = useState<MetricKey>('voluntaryTurnover')
  const { label, format } = METRICS[metric]
  const rows = data.byUnit.map((unit) => ({ id: unit.id, name: unit.name, value: valueOf(unit, metric) }))
  const selectedId = data.selected.unitId

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>По подразделениям</h2>
        </CardTitle>
        <CardDescription>{label}</CardDescription>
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

        <ChartContainer config={config} className="h-[260px] w-full">
          <BarChart accessibilityLayer data={rows} layout="vertical" margin={{ left: 0, right: 48 }}>
            <CartesianGrid horizontal={false} />
            <YAxis dataKey="name" type="category" tickLine={false} axisLine={false} width={112} />
            <XAxis type="number" hide />
            <ChartTooltip
              cursor={false}
              content={<ChartTooltipContent hideLabel formatter={(value) => format(Number(value))} />}
            />
            {/* minPointSize: нулевое значение остаётся видимой тонкой полоской с подписью. */}
            <Bar dataKey="value" radius={4} minPointSize={2}>
              {rows.map((row) => (
                <Cell
                  key={row.id}
                  fill={selectedId === null || row.id === selectedId ? 'var(--primary)' : 'var(--muted-foreground)'}
                />
              ))}
              <LabelList
                dataKey="value"
                position="right"
                className="fill-foreground text-xs"
                formatter={(value: unknown) => format(Number(value))}
              />
            </Bar>
          </BarChart>
        </ChartContainer>
      </CardContent>
    </Card>
  )
}
