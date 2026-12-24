// Сценарии «что если» для консультанта (функция pay_scenario): индексация, выравнивание по этапам и окупаемость выравнивания.
// Как и везде, считает код, а модель только пересказывает готовые строки.
import { COMPA_WARNING_RATIO } from '../shared/rules.ts'
import { formatDecimal, formatMoney, formatPercent, formatRatio } from '../src/format.ts'
import type { Db } from './db.ts'
import { loadHrContext, turnoverCost } from './hr-data.ts'
import { ensureSeeded } from './seed/index.ts'
import { getSummary } from './summary.ts'

export const SCENARIO_KINDS = ['index', 'stages', 'payback'] as const
export type ScenarioKind = (typeof SCENARIO_KINDS)[number]

export const MAX_INDEX_PERCENT = 50
export const MIN_STAGES = 2
export const MAX_STAGES = 4
export const DEFAULT_STAGES = 3

export interface ScenarioArgs {
  kind: ScenarioKind
  unit?: string
  percent?: number
  target_compa_ratio?: number
  stages?: number
}

const round = (value: number | null) => (value === null ? null : Math.round(value))

/**
 * Сценарий: оклады всех работающих в подразделении растут на один и тот же процент, пока средний compa-ratio не достигнет цели.
 * Compa-ratio при этом умножается на тот же коэффициент, поэтому k = цель / текущий, добавка к месячному ФОТ = ФОТ × (k − 1).
 * Подразделение, которое на экране уже не ниже цели, стоит 0.
 */
export function payGapCost(fot: number, compaRatio: number | null, target: number) {
  if (compaRatio === null || compaRatio <= 0) return null
  if (Math.round(compaRatio * 100) >= Math.round(target * 100)) return { raisePercent: 0, perMonth: 0 }
  const k = target / compaRatio
  return { raisePercent: (k - 1) * 100, perMonth: fot * (k - 1) }
}

const money = (value: number | null) => formatMoney(round(value))

/**
 * Стоимость повышения всех окладов на один и тот же процент (pay_scenario kind=index и заявка prepare_raise):
 * добавка к месячному ФОТ и к годовому. Единственное место этой формулы.
 */
export function indexCost(fot: number, percent: number) {
  return { perMonth: (fot * percent) / 100, perYear: (fot * percent * 12) / 100 }
}

export async function payScenario(db: Db, args: ScenarioArgs) {
  // Сначала данные, потом чтение: на пустой базе параллельный getSummary увидел бы пустоту.
  await ensureSeeded(db)
  const [summary, context] = await Promise.all([getSummary(db, null), loadHrContext(db)])
  if (summary === null || summary === 'unknown-unit' || context === null) return null

  const rows = summary.byUnit.filter((row) => args.unit === undefined || row.name === args.unit)
  const as_of = summary.period.asOf

  if (args.kind === 'index') {
    const percent = args.percent ?? 0
    // Всё, что растёт вместе с окладами: ФОТ, средний оклад и compa-ratio умножаются на один коэффициент.
    const factor = 1 + percent / 100
    const raised = (fot: number, averageSalary: number | null, compaRatio: number | null) => ({
      payroll_per_month: money(fot),
      payroll_per_month_after: money(fot + indexCost(fot, percent).perMonth),
      payroll_per_year: money(fot * 12),
      payroll_per_year_after: money((fot + indexCost(fot, percent).perMonth) * 12),
      average_salary: money(averageSalary),
      average_salary_after: money(averageSalary === null ? null : averageSalary * factor),
      compa_ratio: formatRatio(compaRatio),
      compa_ratio_after: formatRatio(compaRatio === null ? null : compaRatio * factor),
      cost_per_month: money(indexCost(fot, percent).perMonth),
      cost_per_year: money(indexCost(fot, percent).perYear),
    })
    const units = rows.map((row) => ({ name: row.name, ...raised(row.fot, row.averageSalary, row.compaRatio) }))
    // Итог по тем подразделениям, что вошли в ответ: по всей компании берём готовые средние из сводки.
    const fot = rows.reduce((total, row) => total + row.fot, 0)
    const whole = args.unit === undefined ? summary.total : rows[0]
    return {
      kind: 'index',
      period: { as_of },
      method: 'Оценка: оклады всех работающих растут на один и тот же процент. Не бюджет и не прогноз',
      raise_percent: formatPercent(percent),
      found: units.length,
      units,
      total: raised(fot, whole?.averageSalary ?? null, whole?.compaRatio ?? null),
    }
  }

  const target = args.target_compa_ratio ?? COMPA_WARNING_RATIO

  if (args.kind === 'stages') {
    const stages = args.stages ?? DEFAULT_STAGES
    const perUnit = rows.map((row) => ({
      row,
      steps: Array.from({ length: stages }, (_, index) => {
        // Цель каждого этапа лежит ровно на своей доле пути от нынешнего compa-ratio до итоговой.
        const stageTarget = row.compaRatio === null ? target : row.compaRatio + ((target - row.compaRatio) * (index + 1)) / stages
        return { stageTarget, cost: payGapCost(row.fot, row.compaRatio, stageTarget) }
      }),
    }))
    return {
      kind: 'stages',
      period: { as_of },
      method: `Оценка: выравнивание до цели ${formatRatio(target)} в ${stages} этапа(ов) равными шагами по compa-ratio. Стоимость каждого этапа накопительная (всё, что уже поднято, плюс шаг)`,
      target_compa_ratio: formatRatio(target),
      stages,
      found: perUnit.length,
      units: perUnit.map(({ row, steps }) => ({
        name: row.name,
        compa_ratio: formatRatio(row.compaRatio),
        stages: steps.map((step, index) => ({
          stage: index + 1,
          target_compa_ratio: formatRatio(step.stageTarget),
          raise_percent: formatPercent(step.cost === null ? null : step.cost.raisePercent),
          cost_per_month: money(step.cost?.perMonth ?? null),
          cost_per_year: money(step.cost === null ? null : step.cost.perMonth * 12),
        })),
      })),
      total_by_stage: Array.from({ length: stages }, (_, index) => {
        const perMonth = perUnit.reduce((total, { steps }) => total + (steps[index].cost?.perMonth ?? 0), 0)
        return { stage: index + 1, cost_per_month: money(perMonth), cost_per_year: money(perMonth * 12) }
      }),
    }
  }

  // payback: сколько ушедших надо удержать, чтобы выравнивание окупилось.
  const perUnit = rows.map((row) => {
    const gapYear = (payGapCost(row.fot, row.compaRatio, target)?.perMonth ?? 0) * 12
    const own = context.people.filter((person) => person.unit === row.name)
    const cost = turnoverCost(own, context)
    return { name: row.name, gapYear, ...cost }
  })
  const view = (item: { gapYear: number; voluntary: number; perLeaver: number | null; total: number | null }) => {
    const toAvoid = item.perLeaver !== null && item.perLeaver > 0 ? item.gapYear / item.perLeaver : null
    return {
      gap_cost_per_year: money(item.gapYear),
      voluntary_leavers_12m: formatDecimal(item.voluntary).replace(/,0$/, ''),
      turnover_cost_per_year: money(item.total),
      leavers_to_retain_to_break_even: formatDecimal(toAvoid === null ? null : Math.round(toAvoid * 10) / 10),
      share_of_voluntary_leavers_to_retain: formatPercent(toAvoid === null || item.voluntary === 0 ? null : (toAvoid / item.voluntary) * 100),
      pays_back_if_all_leavers_retained: item.total === null ? null : item.gapYear <= item.total,
    }
  }
  const sums = perUnit.reduce(
    (total, item) => ({ gapYear: total.gapYear + item.gapYear, voluntary: total.voluntary + item.voluntary, total: total.total + (item.total ?? 0) }),
    { gapYear: 0, voluntary: 0, total: 0 },
  )
  return {
    kind: 'payback',
    period: { as_of },
    method: `Оценка: выравнивание до compa-ratio ${formatRatio(target)} против стоимости добровольных уходов за 12 месяцев (стоимость замены одного ушедшего = средняя стоимость найма + два месячных оклада). «Окупается» значит, что удержать надо не больше, чем уходит сейчас. Это не прогноз, а порядок величин`,
    target_compa_ratio: formatRatio(target),
    found: perUnit.length,
    units: perUnit.map((item) => ({ name: item.name, ...view(item) })),
    total: view({ ...sums, perLeaver: sums.voluntary > 0 ? sums.total / sums.voluntary : null }),
  }
}
