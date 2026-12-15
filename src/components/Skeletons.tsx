import { Card, CardContent, CardHeader } from '@/components/ui/card'

// Заглушки на время загрузки. Высота близка к высоте готовых блоков, чтобы страница
// не «прыгала» при появлении данных (смещение макета влияет на оценку PageSpeed).
const bar = 'animate-pulse rounded bg-muted'

export function ChartSkeleton() {
  return (
    <Card className="min-h-[566px] md:min-h-[506px]" aria-hidden="true">
      <CardHeader className="gap-2">
        <div className={`${bar} h-5 w-44`} />
        <div className={`${bar} h-4 w-24`} />
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div className="flex gap-2">
          <div className={`${bar} h-9 w-28`} />
          <div className={`${bar} h-9 w-28`} />
          <div className={`${bar} h-9 w-28`} />
        </div>
        <div className="flex h-[300px] flex-col justify-around gap-3">
          {[72, 100, 58, 8, 54].map((width, index) => (
            <div key={index} className={`${bar} h-7`} style={{ width: `${width}%` }} />
          ))}
        </div>
      </CardContent>
    </Card>
  )
}

export function TableSkeleton() {
  return (
    <Card className="min-h-[448px] md:min-h-[388px]" aria-hidden="true">
      <CardHeader className="gap-2">
        <div className={`${bar} h-5 w-36`} />
        <div className={`${bar} h-4 w-72 max-w-full`} />
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {Array.from({ length: 7 }, (_, index) => (
          <div key={index} className={`${bar} h-7`} />
        ))}
      </CardContent>
    </Card>
  )
}
