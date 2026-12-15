// Чтение агрегатов для главной страницы: считает база, Worker только собирает ответ.
import type { PreviousMetrics, SummaryResponse, UnitMetrics } from '../shared/api.ts'
import { addMonths, monthEnd, monthStart, periodMonths, voluntaryTurnover } from '../shared/metrics.ts'
import type { Db } from './db.ts'

export const PERIOD_LENGTH = 12

// Работающие на дату: принят не позже даты и не уволен до неё (формулу см. в README).
const WORKING_NOW = `
  SELECT unit_id,
         count(*) AS headcount,
         coalesce(sum(salary), 0) AS fot,
         -- Compa-Ratio: строки с salary_mid = 0 пропускаются, деления на ноль нет.
         coalesce(sum(CASE WHEN salary_mid > 0 THEN 1.0 * salary / salary_mid END), 0) AS compa_sum,
         count(CASE WHEN salary_mid > 0 THEN 1 END) AS compa_n
  FROM employees
  WHERE hire_date <= ? AND (term_date IS NULL OR term_date >= ?)
  GROUP BY unit_id`

const VOLUNTARY_LEAVERS = `
  SELECT unit_id, count(*) AS leavers
  FROM employees
  WHERE term_type = 'voluntary' AND term_date >= ? AND term_date <= ?
  GROUP BY unit_id`

// Средняя численность за период: среднее из численностей на конец месяцев.
const AVERAGE_HEADCOUNT = `
  SELECT unit_id, avg(headcount) AS average_headcount
  FROM monthly_snapshots
  WHERE month >= ? AND month <= ?
  GROUP BY unit_id`

type Row = Record<string, number>

interface Totals {
  headcount: number
  fot: number
  compaSum: number
  compaN: number
  leavers: number
  averageHeadcount: number
}

const EMPTY: Totals = { headcount: 0, fot: 0, compaSum: 0, compaN: 0, leavers: 0, averageHeadcount: 0 }

function toMetrics(totals: Totals): UnitMetrics {
  return {
    headcount: totals.headcount,
    voluntaryTurnover: voluntaryTurnover(totals.leavers, totals.averageHeadcount),
    averageSalary: totals.headcount > 0 ? totals.fot / totals.headcount : null,
    fot: totals.fot,
    compaRatio: totals.compaN > 0 ? totals.compaSum / totals.compaN : null,
  }
}

const toPrevious = (totals: Totals): PreviousMetrics => {
  const { headcount, averageSalary, fot, compaRatio } = toMetrics(totals)
  return { headcount, averageSalary, fot, compaRatio }
}

const sum = (a: Totals, b: Totals): Totals => ({
  headcount: a.headcount + b.headcount,
  fot: a.fot + b.fot,
  compaSum: a.compaSum + b.compaSum,
  compaN: a.compaN + b.compaN,
  leavers: a.leavers + b.leavers,
  // Среднее по сумме подразделений равно сумме их средних.
  averageHeadcount: a.averageHeadcount + b.averageHeadcount,
})

/** Сводка за последние 12 месяцев данных. 'unknown-unit', если такого подразделения нет; null, если данных нет. */
export async function getSummary(db: Db, unitId: number | null): Promise<SummaryResponse | 'unknown-unit' | null> {
  const [unitsResult, lastMonthRow] = await Promise.all([
    db.prepare('SELECT id, name FROM org_units ORDER BY id').all<{ id: number; name: string }>(),
    db.prepare('SELECT max(month) AS month FROM monthly_snapshots').first<{ month: string | null }>(),
  ])
  const units = unitsResult.results
  const lastMonth = lastMonthRow?.month
  if (units.length === 0 || !lastMonth) return null
  if (unitId !== null && !units.some((unit) => unit.id === unitId)) return 'unknown-unit'

  const months = periodMonths(lastMonth, PERIOD_LENGTH)
  const asOf = monthEnd(lastMonth)
  // Динамика: те же «работающие на дату», но на конец предыдущего месяца.
  const previousAsOf = monthEnd(addMonths(lastMonth, -1))
  const [working, leavers, averages, workingBefore] = (await db.batch([
    db.prepare(WORKING_NOW).bind(asOf, asOf),
    db.prepare(VOLUNTARY_LEAVERS).bind(monthStart(months[0]), asOf),
    db.prepare(AVERAGE_HEADCOUNT).bind(months[0], lastMonth),
    db.prepare(WORKING_NOW).bind(previousAsOf, previousAsOf),
  ])) as { results: Row[] }[]

  const byId = (rows: Row[]) => new Map(rows.map((row) => [row.unit_id, row]))
  const workingById = byId(working.results)
  const leaversById = byId(leavers.results)
  const averagesById = byId(averages.results)
  const workingBeforeById = byId(workingBefore.results)

  const perUnit = units.map((unit) => {
    const now = workingById.get(unit.id)
    const totals: Totals = {
      headcount: now?.headcount ?? 0,
      fot: now?.fot ?? 0,
      compaSum: now?.compa_sum ?? 0,
      compaN: now?.compa_n ?? 0,
      leavers: leaversById.get(unit.id)?.leavers ?? 0,
      averageHeadcount: averagesById.get(unit.id)?.average_headcount ?? 0,
    }
    const before = workingBeforeById.get(unit.id)
    const previous: Totals = {
      ...EMPTY,
      headcount: before?.headcount ?? 0,
      fot: before?.fot ?? 0,
      compaSum: before?.compa_sum ?? 0,
      compaN: before?.compa_n ?? 0,
    }
    return { unit, totals, previous }
  })

  const companyTotals = perUnit.reduce((acc, item) => sum(acc, item.totals), EMPTY)
  const companyPrevious = perUnit.reduce((acc, item) => sum(acc, item.previous), EMPTY)
  const selectedUnit = perUnit.find((item) => item.unit.id === unitId)

  return {
    period: { from: months[0], to: lastMonth, months: PERIOD_LENGTH, asOf },
    selected: {
      unitId,
      name: selectedUnit?.unit.name ?? 'Вся компания',
      metrics: toMetrics(selectedUnit?.totals ?? companyTotals),
    },
    previous: { asOf: previousAsOf, metrics: toPrevious(selectedUnit?.previous ?? companyPrevious) },
    byUnit: perUnit.map(({ unit, totals }) => ({ id: unit.id, name: unit.name, ...toMetrics(totals) })),
    total: toMetrics(companyTotals),
  }
}
