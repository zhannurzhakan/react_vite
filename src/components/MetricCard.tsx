import { TriangleAlert } from 'lucide-react'
import type { Severity } from '../../shared/rules.ts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import type { Change } from '../format.ts'

interface Props {
  label: string
  value: string
  hint: string
  /** Подсветка по демо-правилам; `note` — её текст, например «выше порога 20 %». */
  severity?: Severity
  note?: string | null
  /** Изменение к предыдущему месяцу; `null` — сравнить не с чем. */
  change: Change | null
  /** С чем сравниваем, например «к 31 окт». */
  changeLabel: string
}

const TONE: Partial<Record<Severity, string>> = {
  danger: 'border-danger/60 text-danger',
  warning: 'border-warning/60 text-warning',
}

export function MetricCard({ label, value, hint, severity = 'none', note = null, change, changeLabel }: Props) {
  const flagged = note !== null && TONE[severity] !== undefined

  return (
    <Card className={cn('gap-2 py-4', flagged && TONE[severity])}>
      <CardHeader className="gap-1 px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-4 text-xs">
        {flagged ? (
          <span className="inline-flex items-center gap-1 font-medium">
            <TriangleAlert className="size-3.5" aria-hidden="true" />
            {note}
          </span>
        ) : (
          <span className="text-muted-foreground">{hint}</span>
        )}
        {/* Динамика нейтральная: рост численности или оклада не хорош и не плох сам по себе. */}
        <span className="text-muted-foreground tabular-nums">
          {changeLabel}:{' '}
          {change ? (
            <span className="font-medium text-foreground">
              <span aria-hidden="true">{change.mark} </span>
              {change.text}
            </span>
          ) : (
            'нет данных'
          )}
        </span>
      </CardContent>
    </Card>
  )
}

/** Заглушка на время загрузки: те же размеры, что у карточки. */
export function MetricCardSkeleton() {
  return (
    <Card className="gap-2 py-4" aria-hidden="true">
      <CardHeader className="gap-2 px-4">
        <div className="h-4 w-24 animate-pulse rounded bg-muted" />
        <div className="h-8 w-32 animate-pulse rounded bg-muted" />
      </CardHeader>
      <CardContent className="flex flex-col gap-1 px-4">
        <div className="h-4 w-40 animate-pulse rounded bg-muted" />
        <div className="h-4 w-32 animate-pulse rounded bg-muted" />
      </CardContent>
    </Card>
  )
}
