import { describe, expect, it, vi } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'
import type { ConsultantResponse } from '../shared/api.ts'
import { formatMoney, formatPercent } from '../src/format.ts'
import { MODEL, type ChatModel, type ChatRequest, checkHrDataArguments, checkScenarioArguments, GET_HR_DATA_TOOL, PAY_SCENARIO_TOOL } from './consultant.ts'
import { HR_DATA_TOPICS, hrData, loadHrContext, type HrTopicId } from './hr-data.ts'
import { payGapCost, payScenario } from './hr-scenarios.ts'
import worker, { type Env } from './index.ts'
import { deriveDemo, QUARTERS } from './seed/demo.ts'
import { DEFAULT_SEED, generateDataset } from './seed/generate.ts'
import { ensureSeeded, seed_synthetic_data } from './seed/index.ts'
import { getSummary } from './summary.ts'
import { UNIT_NAMES } from '../shared/types.ts'

type Row = Record<string, any>
const UNITS = [...UNIT_NAMES]

async function topic(db: ReturnType<typeof createNodeD1>, id: HrTopicId, unit?: string) {
  const result = await hrData(db, id, unit)
  expect(result).not.toBeNull()
  return result as { found: number; units: Row[]; company_total: Row; method: string; period: Row }
}
const unitRow = (rows: Row[], name: string) => rows.find((row) => row.name === name)!
const number = (text: string) => Number(text.replace(/[\s\u00a0\u202f₸%]/g, '').replace(',', '.').replace('−', '-'))

describe('демо-данные: генератор', () => {
  const data = generateDataset(DEFAULT_SEED)

  it('воспроизводимы: тот же seed даёт те же данные, другой даёт другие', () => {
    const a = deriveDemo(data.orgUnits, data.employees, DEFAULT_SEED)
    expect(deriveDemo(data.orgUnits, data.employees, DEFAULT_SEED)).toEqual(a)
    expect(deriveDemo(data.orgUnits, data.employees, DEFAULT_SEED + 1).extras).not.toEqual(a.extras)
  })

  it('по строке на каждого сотрудника, значения в допустимых границах, уволенные и работающие различаются', () => {
    const demo = deriveDemo(data.orgUnits, data.employees, DEFAULT_SEED)
    expect(demo.extras).toHaveLength(data.employees.length)
    expect(new Set(demo.extras.map((row) => row.employee_no)).size).toBe(data.employees.length)
    const byNo = new Map(data.employees.map((employee) => [employee.employee_no, employee]))
    for (const row of demo.extras) {
      const employee = byNo.get(row.employee_no)!
      expect(row.performance).toBeGreaterThanOrEqual(1)
      expect(row.performance).toBeLessThanOrEqual(5)
      expect(row.birth_year).toBeLessThan(2007)
      // Причина увольнения и риск ухода взаимоисключают друг друга.
      expect(row.term_reason === null).toBe(employee.term_date === null)
      expect(row.attrition_risk === null).toBe(employee.term_date !== null)
      expect(row.has_successor <= row.is_critical).toBe(true)
      // Прибавка не отрицательная: прежний оклад не выше нынешнего.
      if (row.salary_prev !== null) expect(row.salary_prev).toBeLessThanOrEqual(employee.salary)
    }
    expect(demo.quarters).toHaveLength(data.orgUnits.length * QUARTERS.length)
    expect(demo.market).toHaveLength(5)
  })
})

describe('базa: запись, досоздание, перегенерация', () => {
  it('пустая база получает данные тем сразу', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    const count = async (table: string) => (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())!.n
    expect(await count('employee_extras')).toBe(await count('employees'))
    expect(await count('unit_quarters')).toBe(20)
    expect(await count('hiring_funnel')).toBe(20)
    expect(await count('market_pay')).toBe(5)
  })

  it('база, созданная до демо-данных, досоздаёт их и не меняет сотрудников', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    const before = (await db.prepare('SELECT * FROM employee_extras ORDER BY employee_no').all()).results
    const employeesBefore = (await db.prepare('SELECT * FROM employees ORDER BY employee_no').all()).results
    for (const table of ['employee_extras', 'unit_quarters', 'hiring_funnel', 'market_pay']) await db.prepare(`DELETE FROM ${table}`).run()

    await ensureSeeded(db)
    expect((await db.prepare('SELECT * FROM employee_extras ORDER BY employee_no').all()).results).toEqual(before)
    expect((await db.prepare('SELECT * FROM employees ORDER BY employee_no').all()).results).toEqual(employeesBefore)
    // Повторный вызов ничего не дублирует.
    await ensureSeeded(db)
    expect((await db.prepare('SELECT count(*) AS n FROM employee_extras').first<{ n: number }>())!.n).toBe(before.length)
  })

  it('перегенерация заменяет и демо-данные, внешние ключи не мешают', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    await seed_synthetic_data(db, { reset: true, seed: 7 })
    const same = generateDataset(7)
    const extras = (await db.prepare('SELECT employee_no FROM employee_extras').all<{ employee_no: string }>()).results
    expect(new Set(extras.map((row) => row.employee_no))).toEqual(new Set(same.employees.map((employee) => employee.employee_no)))
    expect(deriveDemo(same.orgUnits, same.employees, 7).extras).toHaveLength(extras.length)
  })
})

describe('до применения миграции 0003', () => {
  it('сайт работает как раньше: сводка отвечает, а не падает', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const db = createNodeD1()
    await ensureSeeded(db)
    for (const table of ['employee_extras', 'unit_quarters', 'hiring_funnel', 'market_pay']) await db.prepare(`DROP TABLE ${table}`).run()
    const env = { DB: db } as unknown as Env
    const response = await worker.fetch(new Request('http://test/api/summary') as unknown as Parameters<typeof worker.fetch>[0], env)
    expect(response.status).toBe(200)
    error.mockRestore()
  })

  it('функции тем отвечают ошибкой, а не обрывают разговор', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const db = createNodeD1()
    await ensureSeeded(db)
    await db.prepare('DROP TABLE unit_quarters').run()
    const replies = [
      { choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name: 'get_hr_data', arguments: '{"topic":"engagement"}' } }] }, finish_reason: 'tool_calls' }] },
      { choices: [{ message: { role: 'assistant', content: 'Данные этой темы недоступны.' }, finish_reason: 'stop' }] },
    ]
    let turn = 0
    const ai: ChatModel = { run: async () => replies[turn++] }
    const response = await worker.fetch(
      new Request('http://test/api/consultant', { method: 'POST', body: JSON.stringify({ question: 'Какой eNPS?' }) }) as unknown as Parameters<typeof worker.fetch>[0],
      { DB: db, AI: ai } as unknown as Env,
    )
    expect(response.status).toBe(200)
    expect(((await response.json()) as ConsultantResponse).calls[0]).toMatchObject({ name: 'get_hr_data', ok: false })
    error.mockRestore()
  })
})

describe('get_hr_data: темы', () => {
  it('каждая тема отвечает по всем подразделениям и по компании, с методом и периодом', async () => {
    const db = createNodeD1()
    for (const id of HR_DATA_TOPICS) {
      const result = await topic(db, id)
      expect(result.found, id).toBe(5)
      expect(result.units.map((row) => row.name), id).toEqual(UNITS)
      expect(Object.keys(result.company_total).length, id).toBeGreaterThan(2)
      expect(result.method.length, id).toBeGreaterThan(20)
      expect(result.period).toEqual({ from: '2025-12', to: '2026-11', as_of: '2026-11-30' })
      // Пустых значений вместо чисел быть не должно, кроме честного «—» там, где считать нечего.
      expect(JSON.stringify(result), id).not.toMatch(/NaN|undefined|Infinity/)
    }
  })

  it('фильтр по подразделению оставляет одну строку, итог по компании остаётся', async () => {
    const db = createNodeD1()
    const all = await topic(db, 'turnover')
    const one = await topic(db, 'turnover', 'ТОиР')
    expect(one.found).toBe(1)
    expect(one.units[0]).toEqual(unitRow(all.units, 'ТОиР'))
    expect(one.company_total).toEqual(all.company_total)
  })

  it('текучесть и численность совпадают с дашбордом', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    const summary = (await getSummary(db, null)) as Exclude<Awaited<ReturnType<typeof getSummary>>, null | 'unknown-unit'>
    const turnover = await topic(db, 'turnover')
    const structure = await topic(db, 'structure')
    for (const row of summary.byUnit) {
      expect(unitRow(turnover.units, row.name).voluntary_turnover).toBe(formatPercent(row.voluntaryTurnover))
      expect(number(unitRow(structure.units, row.name).headcount)).toBe(row.headcount)
    }
    expect(turnover.company_total.voluntary_turnover).toBe(formatPercent(summary.total.voluntaryTurnover))
    expect(number(structure.company_total.headcount)).toBe(summary.total.headcount)
  })

  it('перекосы заданы планом: Наземная служба, ТОиР, Коммерция, Бэк-офис', async () => {
    const db = createNodeD1()
    const engagement = await topic(db, 'engagement')
    const enps = (name: string) => number(unitRow(engagement.units, name).enps)
    expect(enps('Коммерция')).toBeGreaterThan(enps('Бортпроводники'))
    expect(UNITS.filter((name) => name !== 'Наземная служба').every((name) => enps('Наземная служба') < enps(name))).toBe(true)
    expect(unitRow(engagement.units, 'Наземная служба').enps_trend).toBe('падает')
    expect(unitRow(engagement.units, 'Коммерция').enps_trend).toBe('растёт')

    const absence = await topic(db, 'absence')
    const overtime = (name: string) => number(unitRow(absence.units, name).average_overtime_hours_per_month)
    expect(UNITS.filter((name) => name !== 'Наземная служба').every((name) => overtime('Наземная служба') > overtime(name))).toBe(true)

    const pay = await topic(db, 'pay')
    expect(number(unitRow(pay.units, 'ТОиР').salary_to_market)).toBeLessThan(0.9)
    expect(number(pay.company_total.salary_to_market)).toBeLessThan(1)

    const critical = await topic(db, 'critical_roles')
    const withoutShare = (name: string) => number(unitRow(critical.units, name).without_successor.share)
    expect(withoutShare('ТОиР')).toBeGreaterThan(50)
    expect(withoutShare('Коммерция')).toBeLessThan(withoutShare('ТОиР'))

    const budget = await topic(db, 'budget')
    expect(unitRow(budget.units, 'Бэк-офис').fact_above_budget).toBe(true)
    expect(unitRow(budget.units, 'Бэк-офис').months_over_budget_12m).toBe('12')
    expect(unitRow(budget.units, 'Коммерция').fact_above_budget).toBe(false)
  })

  it('ФОТ в теме budget сходится с дашбордом: те же срезы, что и сумма окладов', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    const summary = (await getSummary(db, null)) as Exclude<Awaited<ReturnType<typeof getSummary>>, null | 'unknown-unit'>
    const budget = await topic(db, 'budget')
    for (const row of summary.byUnit) expect(unitRow(budget.units, row.name).fot_per_month).toBe(formatMoney(row.fot))
    expect(budget.company_total.fot_per_month).toBe(formatMoney(summary.total.fot))
  })

  it('обучение и льготы связаны с удержанием, оценка с окладом: сравнения групп видны в данных', async () => {
    const db = createNodeD1()
    const learning = await topic(db, 'learning')
    const effect = learning.company_total.training_effect
    expect(number(effect.trained.left_in_period)).toBeLessThan(number(effect.others.left_in_period))
    expect(number(effect.trained.average_performance_of_5)).toBeGreaterThan(number(effect.others.average_performance_of_5))

    const benefits = await topic(db, 'benefits')
    const retention = benefits.company_total.retention_effect
    expect(number(retention.three_or_more.left_in_period)).toBeLessThan(number(retention.fewer.left_in_period))

    const productivity = await topic(db, 'productivity')
    expect(number(productivity.company_total.performance_vs_pay.correlation)).toBeGreaterThan(0)
  })

  it('разрыв в оплате считается внутри подразделения и грейда и заметен по компании', async () => {
    const db = createNodeD1()
    const diversity = await topic(db, 'diversity')
    expect(number(diversity.company_total.pay_gap_percent)).toBeGreaterThan(0)
    const women = number(diversity.company_total.women.count)
    const men = number(diversity.company_total.men.count)
    const structure = await topic(db, 'structure')
    expect(women + men).toBe(number(structure.company_total.headcount))
    expect(diversity.company_total.age_groups.map((group: Row) => number(group.count)).reduce((a: number, b: number) => a + b, 0)).toBe(women + men)
  })

  it('воронка найма сужается, выходы равны принятым', async () => {
    const db = createNodeD1()
    const hiring = await topic(db, 'hiring')
    const funnel = hiring.company_total.funnel.map((stage: Row) => number(stage.candidates))
    expect(funnel).toEqual([...funnel].sort((a, b) => b - a))
    expect(funnel[3]).toBe(number(hiring.company_total.hired_12m))
    const hires = hiring.company_total.by_source.map((source: Row) => number(source.hires)).reduce((a: number, b: number) => a + b, 0)
    expect(hires).toBe(number(hiring.company_total.hired_12m))
  })

  it('итог по компании совпадает с суммой подразделений там, где величина складывается', async () => {
    const db = createNodeD1()
    const structure = await topic(db, 'structure')
    const sum = (key: string) => structure.units.map((row) => number(row[key])).reduce((a, b) => a + b, 0)
    expect(sum('headcount')).toBe(number(structure.company_total.headcount))
    expect(sum('hired_12m')).toBe(number(structure.company_total.hired_12m))
    expect(sum('left_12m')).toBe(number(structure.company_total.left_12m))
  })

  it('данные не содержат ФИО: сотрудники только по номеру', async () => {
    const db = createNodeD1()
    const context = (await loadHrContext(db))!
    expect(Object.keys(context.people[0]).sort()).not.toContain('name')
    const turnover = await topic(db, 'turnover')
    expect(JSON.stringify(turnover)).toMatch(/E\d{4}/)
  })
})

describe('pay_scenario', () => {
  it('индексация: стоимость = ФОТ × процент, итог складывает код', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    const summary = (await getSummary(db, null)) as Exclude<Awaited<ReturnType<typeof getSummary>>, null | 'unknown-unit'>
    const result = (await payScenario(db, { kind: 'index', percent: 5 }))!
    expect(result.kind).toBe('index')
    const rows = (result as Row).units as Row[]
    for (const row of summary.byUnit) expect(unitRow(rows, row.name).cost_per_month).toBe(formatMoney(Math.round(row.fot * 0.05)))
    expect((result as Row).total.cost_per_month).toBe(formatMoney(Math.round(summary.total.fot * 0.05)))
    expect((result as Row).total.cost_per_year).toBe(formatMoney(Math.round(summary.total.fot * 0.05 * 12)))
  })

  it('этапы: стоимость растёт от этапа к этапу и последний этап равен выравниванию за один шаг', async () => {
    const db = createNodeD1()
    await ensureSeeded(db)
    const summary = (await getSummary(db, null)) as Exclude<Awaited<ReturnType<typeof getSummary>>, null | 'unknown-unit'>
    const toir = summary.byUnit.find((row) => row.name === 'ТОиР')!
    const result = (await payScenario(db, { kind: 'stages', unit: 'ТОиР', target_compa_ratio: 0.9, stages: 3 })) as Row
    const stages = result.units[0].stages as Row[]
    expect(stages).toHaveLength(3)
    const costs = stages.map((stage) => number(stage.cost_per_month))
    expect(costs).toEqual([...costs].sort((a, b) => a - b))
    expect(costs[0]).toBeGreaterThan(0)
    expect(stages[2].cost_per_month).toBe(formatMoney(Math.round(payGapCost(toir.fot, toir.compaRatio, 0.9)!.perMonth)))
    expect(result.total_by_stage).toHaveLength(3)
  })

  it('окупаемость: цифры сходятся с turnover и pay_gap_cost, вывод «окупается» следует из сравнения', async () => {
    const db = createNodeD1()
    const turnover = await topic(db, 'turnover', 'ТОиР')
    const result = (await payScenario(db, { kind: 'payback', unit: 'ТОиР', target_compa_ratio: 0.9 })) as Row
    const row = result.units[0]
    expect(row.turnover_cost_per_year).toBe(turnover.units[0].voluntary_turnover_cost_12m)
    const gap = number(row.gap_cost_per_year)
    const cost = number(row.turnover_cost_per_year)
    expect(row.pays_back_if_all_leavers_retained).toBe(gap <= cost)
    expect(number(row.leavers_to_retain_to_break_even)).toBeGreaterThan(0)
  })
})

describe('проверка аргументов', () => {
  it('get_hr_data', () => {
    expect(checkHrDataArguments('{"topic":"hiring"}')).toEqual({ ok: true, args: { topic: 'hiring' } })
    expect(checkHrDataArguments({ topic: 'pay', unit: 'ТОиР', evil: 'DROP TABLE' })).toEqual({ ok: true, args: { topic: 'pay', unit: 'ТОиР' } })
    expect(checkHrDataArguments({ topic: 'pay', unit: null })).toEqual({ ok: true, args: { topic: 'pay' } })
    expect(checkHrDataArguments({})).toMatchObject({ ok: false })
    expect(checkHrDataArguments({ topic: 'salaries' })).toMatchObject({ ok: false })
    expect(checkHrDataArguments({ topic: 'pay', unit: 'Бухгалтерия' })).toMatchObject({ ok: false })
    expect(checkHrDataArguments('{')).toMatchObject({ ok: false })
    expect(GET_HR_DATA_TOOL.function.parameters.properties.topic.enum).toEqual([...HR_DATA_TOPICS])
  })

  it('pay_scenario', () => {
    expect(checkScenarioArguments({ kind: 'index', percent: 5 })).toEqual({ ok: true, args: { kind: 'index', percent: 5 } })
    expect(checkScenarioArguments({ kind: 'index' })).toMatchObject({ ok: false })
    expect(checkScenarioArguments({ kind: 'index', percent: 0 })).toMatchObject({ ok: false })
    expect(checkScenarioArguments({ kind: 'index', percent: 500 })).toMatchObject({ ok: false })
    expect(checkScenarioArguments({ kind: 'stages', stages: 3, target_compa_ratio: 0.95 })).toEqual({ ok: true, args: { kind: 'stages', stages: 3, target_compa_ratio: 0.95 } })
    expect(checkScenarioArguments({ kind: 'stages', stages: 9 })).toMatchObject({ ok: false })
    expect(checkScenarioArguments({ kind: 'stages', stages: 2.5 })).toMatchObject({ ok: false })
    expect(checkScenarioArguments({ kind: 'payback', target_compa_ratio: 90 })).toMatchObject({ ok: false })
    expect(checkScenarioArguments({ kind: 'payback' })).toEqual({ ok: true, args: { kind: 'payback' } })
    expect(checkScenarioArguments({ kind: 'magic' })).toMatchObject({ ok: false })
    expect(PAY_SCENARIO_TOOL.function.parameters.required).toEqual(['kind'])
  })
})

describe('консультант и новые функции (модель подменена скриптом)', () => {
  const toolCall = (name: string, args: unknown) => ({
    choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }],
  })
  const text = (content: string) => ({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] })

  function run(...replies: unknown[]) {
    const requests: ChatRequest[] = []
    const ai: ChatModel = {
      async run(model, input) {
        expect(model).toBe(MODEL)
        requests.push({ ...input, messages: structuredClone(input.messages) })
        return replies[requests.length - 1]
      },
    }
    const env = { DB: createNodeD1(), AI: ai } as unknown as Env
    const ask = (question: string) =>
      worker.fetch(new Request('http://test/api/consultant', { method: 'POST', body: JSON.stringify({ question }) }) as unknown as Parameters<typeof worker.fetch>[0], env)
    return { requests, ask }
  }

  it('get_hr_data выполняется, ответ с цифрами из результата проходит проверку', async () => {
    const { requests, ask } = run(toolCall('get_hr_data', { topic: 'critical_roles', unit: 'ТОиР' }), text('В ТОиР критичных должностей 18, без преемника 12.'))
    const response = await ask('Где нет преемников?')
    expect(response.status).toBe(200)
    const body = (await response.json()) as ConsultantResponse
    expect(body.calls).toEqual([{ name: 'get_hr_data', arguments: '{"topic":"critical_roles","unit":"ТОиР"}', ok: true, units: 1, error: null }])
    const toolMessage = requests[1].messages.find((message) => message.role === 'tool') as { content: string }
    expect(JSON.parse(toolMessage.content).units[0].critical_roles).toBeDefined()
    expect(requests[0].tools.map((tool) => tool.function.name)).toContain('get_hr_data')
  })

  it('выдуманное число в ответе по новой теме отвергается', async () => {
    const { ask } = run(toolCall('get_hr_data', { topic: 'hiring' }), text('Вакансия закрывается за 123 дня.'))
    expect((await ask('Сколько закрывается вакансия?')).status).toBe(502)
  })

  it('плохие аргументы: функция не выполняется, журнал помечает ошибку', async () => {
    const { ask } = run(toolCall('get_hr_data', { topic: 'salaries' }), text('Не получилось.'))
    const body = (await (await ask('Что по зарплатам?')).json()) as ConsultantResponse
    expect(body.calls[0]).toMatchObject({ name: 'get_hr_data', ok: false, units: null, arguments: '{}' })
    const { ask: ask2 } = run(toolCall('pay_scenario', { kind: 'index', percent: 500 }), text('Не получилось.'))
    expect(((await (await ask2('Индексация на 500 %?')).json()) as ConsultantResponse).calls[0]).toMatchObject({ name: 'pay_scenario', ok: false })
  })

  it('pay_scenario: индексация на 5 %', async () => {
    const { requests, ask } = run(toolCall('pay_scenario', { kind: 'index', percent: 5 }), text('Индексация на 5 % обойдётся дороже, чем выравнивание.'))
    const response = await ask('Сколько стоит индексация всех окладов на 5 %?')
    expect(response.status).toBe(200)
    const toolMessage = requests[1].messages.find((message) => message.role === 'tool') as { content: string }
    expect(JSON.parse(toolMessage.content).raise_percent).toBe('5,0 %')
  })
})
