import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

export function MetricCard({ label, value, hint }: { label: string; value: string; hint: string }) {
  return (
    <Card className="gap-2 py-4">
      <CardHeader className="gap-1 px-4">
        <CardDescription>{label}</CardDescription>
        <CardTitle className="text-2xl tabular-nums">{value}</CardTitle>
      </CardHeader>
      <CardContent className="px-4 text-xs text-muted-foreground">{hint}</CardContent>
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
      <CardContent className="px-4">
        <div className="h-3 w-40 animate-pulse rounded bg-muted" />
      </CardContent>
    </Card>
  )
}
