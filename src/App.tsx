import { lazy, Suspense, useState } from 'react'
import { Info } from 'lucide-react'
import type { ReseedResponse } from '../shared/api.ts'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { ConsultantDialog } from './components/ConsultantDialog.tsx'
import { Header } from './components/Header.tsx'
import { MetricCard, MetricCardSkeleton } from './components/MetricCard.tsx'
import { ReseedDialog } from './components/ReseedDialog.tsx'
import { ChartSkeleton, TableSkeleton } from './components/Skeletons.tsx'
import { UnitFilter } from './components/UnitFilter.tsx'
import { UnitTable } from './components/UnitTable.tsx'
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
import { compaSeverity, turnoverSeverity } from '../shared/rules.ts'
import { compaNote, turnoverNote } from './severity.ts'
import { useSummary } from './useSummary.ts'

// График (recharts) тяжёлый: грузим отдельным файлом, чтобы карточки появлялись быстрее.
const UnitChart = lazy(() => import('./components/UnitChart.tsx').then((module) => ({ default: module.UnitChart })))

function App() {
  const [unitId, setUnitId] = useState<number | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const { data, error, loading, reload } = useSummary(unitId)

  function handleReseeded(result: ReseedResponse) {
    setNotice(`Данные пересозданы (seed ${result.seed}): ${result.employees} сотрудников.`)
    reload()
  }

  const metrics = data?.selected.metrics
  const before = data?.previous.metrics
  const versus = data ? `к ${formatDayMonth(data.previous.asOf)}` : ''

  return (
    <div className="flex min-h-svh flex-col">
      <Header />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-4 px-4 py-4 md:gap-6 md:py-6">
        <Alert>
          <Info />
          <AlertDescription>Данные вымышленные: авиакомпания SAMGAU и её сотрудники придуманы.</AlertDescription>
        </Alert>

        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">{data?.selected.name ?? 'Вся компания'}</h1>
            <p className="text-sm text-muted-foreground">
              {data
                ? `Период: ${formatMonth(data.period.from)} – ${formatMonth(data.period.to)}, состояние на ${formatDate(data.period.asOf)}`
                : 'Загружаем данные…'}
            </p>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
            <UnitFilter units={data?.byUnit ?? []} value={unitId} onChange={setUnitId} />
            <ConsultantDialog />
            <ReseedDialog onDone={handleReseeded} />
          </div>
        </div>

        {notice && (
          <Alert role="status">
            <AlertDescription>{notice}</AlertDescription>
          </Alert>
        )}

        {error && (
          <Alert variant="destructive" role="alert" className="items-center">
            <AlertDescription className="flex flex-wrap items-center gap-3">
              {error}
              <Button variant="outline" size="sm" onClick={reload}>
                Повторить
              </Button>
            </AlertDescription>
          </Alert>
        )}

        <section
          aria-label="Ключевые метрики"
          aria-busy={loading}
          className={`grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4 ${loading && data ? 'opacity-60' : ''}`}
        >
          {data && metrics ? (
            <>
              <MetricCard
                label="Численность"
                value={formatNumber(metrics.headcount)}
                hint={`на ${formatDate(data.period.asOf)}`}
                change={before ? changeInCount(metrics.headcount, before.headcount) : null}
                changeLabel={versus}
              />
              <MetricCard
                label="Добровольная текучесть"
                value={formatPercent(metrics.voluntaryTurnover)}
                hint={`за ${data.period.months} мес.`}
                // Текучесть считается за 12 месяцев, а данных за год до периода нет: сравнивать не с чем.
                change={null}
                changeLabel={versus}
                severity={turnoverSeverity(metrics.voluntaryTurnover)}
                note={turnoverNote(turnoverSeverity(metrics.voluntaryTurnover))}
              />
              <MetricCard
                label="Средний оклад"
                value={formatMoney(metrics.averageSalary)}
                hint={`ФОТ отдельно: ${formatMoneyShort(metrics.fot)} в месяц`}
                change={before ? changeInPercent(metrics.averageSalary, before.averageSalary) : null}
                changeLabel={versus}
              />
              <MetricCard
                label="Compa-Ratio"
                value={formatRatio(metrics.compaRatio)}
                hint="1,00 — середина вилки оклада"
                change={before ? changeInRatio(metrics.compaRatio, before.compaRatio) : null}
                changeLabel={versus}
                severity={compaSeverity(metrics.compaRatio)}
                note={compaNote(compaSeverity(metrics.compaRatio))}
              />
            </>
          ) : (
            !error && Array.from({ length: 4 }, (_, index) => <MetricCardSkeleton key={index} />)
          )}
        </section>

        {!data && !error && (
          <div className="flex flex-col gap-4 md:gap-6">
            <ChartSkeleton />
            <TableSkeleton />
          </div>
        )}

        {data && (
          <div className={`flex flex-col gap-4 md:gap-6 ${loading ? 'opacity-60' : ''}`}>
            <Suspense fallback={<ChartSkeleton />}>
              <UnitChart data={data} />
            </Suspense>
            <UnitTable data={data} />
          </div>
        )}
      </main>
      <footer className="border-t py-6">
        <p className="mx-auto max-w-6xl px-4 text-sm text-muted-foreground">
          SAMGAU · HR-аналитика · демонстрационная платформа на синтетических данных
        </p>
      </footer>
    </div>
  )
}

export default App
