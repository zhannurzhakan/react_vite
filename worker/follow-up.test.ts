// ДЗ 18: уточнения «а на 7 %», «а в других?», «а год назад?». Модель подменена скриптом, данные и память настоящие.
import { describe, expect, it } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'
import type { ConsultantResponse } from '../shared/api.ts'
import { formatMoney, formatRatio } from '../src/format.ts'
import type { ChatModel, ChatRequest } from './consultant.ts'
import { hrData, NOT_AVAILABLE_LAST_YEAR } from './hr-data.ts'
import { payScenario } from './hr-scenarios.ts'
import worker, { type Env } from './index.ts'
import { ensureSeeded } from './seed/index.ts'
import { getSummary } from './summary.ts'

type Row = Record<string, any>
type Summary = Exclude<Awaited<ReturnType<typeof getSummary>>, null | 'unknown-unit'>

const CLIENT = '11111111-2222-4333-8444-555555555555'
const call = (name: string, args: object) => ({
  choices: [{ message: { role: 'assistant', content: null, tool_calls: [{ id: 'c1', type: 'function', function: { name, arguments: JSON.stringify(args) } }] }, finish_reason: 'tool_calls' }],
})
const text = (content: string) => ({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] })

function chat(...replies: unknown[]) {
  const requests: ChatRequest[] = []
  const ai: ChatModel = {
    async run(_model, input) {
      requests.push({ ...input, messages: structuredClone(input.messages) })
      return replies[requests.length - 1]
    },
  }
  const db = createNodeD1()
  const env = { DB: db, AI: ai } as unknown as Env
  const ask = async (question: string) => {
    const response = await worker.fetch(
      new Request('http://test/api/consultant', { method: 'POST', headers: { 'X-Client-Id': CLIENT }, body: JSON.stringify({ question }) }) as unknown as Parameters<typeof worker.fetch>[0],
      env,
    )
    expect(response.status).toBe(200)
    return (await response.json()) as ConsultantResponse
  }
  return { ask, requests, db }
}

const summaryOf = async (db: ReturnType<typeof createNodeD1>) => {
  await ensureSeeded(db)
  return (await getSummary(db, null)) as Summary
}

describe('«а на 7 %»', () => {
  it('модели видно, что и по какому подразделению считалось раньше', async () => {
    const { ask, requests } = chat(
      call('find_units', { unit: 'ТОиР' }),
      text('Вот данные по ТОиР.'),
      call('pay_scenario', { kind: 'index', unit: 'ТОиР', percent: 7 }),
      text('Посчитано.'),
    )
    await ask('Покажи ТОиР')
    await ask('а на 7 %')
    const system = String(requests[2].messages[0].content)
    expect(system).toContain('- «Покажи ТОиР»: find_units {"unit":"ТОиР"}')
    expect(system).toContain('«А на 7 %»')
  })

  it('код отдаёт «было» и «стало»: ФОТ, средний оклад и compa-ratio', async () => {
    const db = createNodeD1()
    const toir = (await summaryOf(db)).byUnit.find((row) => row.name === 'ТОиР')!
    const result = (await payScenario(db, { kind: 'index', unit: 'ТОиР', percent: 7 })) as Row
    const after = {
      payroll_per_month_after: formatMoney(Math.round(toir.fot * 1.07)),
      average_salary_after: formatMoney(Math.round(toir.averageSalary! * 1.07)),
      compa_ratio: formatRatio(toir.compaRatio),
      compa_ratio_after: formatRatio(toir.compaRatio! * 1.07),
    }
    expect(result.units[0]).toMatchObject(after)
    expect(result.total).toMatchObject(after)
  })
})

describe('одинаковые грейды в других подразделениях', () => {
  it('тема grades даёт все пять грейдов по каждому подразделению, численность сходится с дашбордом', async () => {
    const db = createNodeD1()
    const summary = await summaryOf(db)
    const result = (await hrData(db, 'grades'))!
    for (const unit of result.units as Row[]) {
      expect(unit.by_grade.map((row: Row) => row.grade)).toEqual(['G1', 'G2', 'G3', 'G4', 'G5'])
      const total = unit.by_grade.reduce((sum: number, row: Row) => sum + Number(row.headcount), 0)
      expect(total).toBe(summary.byUnit.find((row) => row.name === unit.name)!.headcount)
    }
  })
})

describe('тот же период прошлого года', () => {
  it('отдаёт только то, что есть на 30.11.2025, и список того, чего нет', async () => {
    const db = createNodeD1()
    const result = (await hrData(db, 'last_year', 'ТОиР')) as Row
    const structure = (await hrData(db, 'structure', 'ТОиР')) as Row
    expect(result.full_period_available).toBe(false)
    expect(result.not_available).toEqual(NOT_AVAILABLE_LAST_YEAR)
    expect(result.method).toContain('декабрь 2024 – ноябрь 2025')
    expect(result.units[0].headcount_year_ago).toBe(structure.units[0].headcount_year_ago)
    // Никаких показателей за период, которого нет.
    expect(Object.keys(result.units[0]).join()).not.toMatch(/turnover|fot|budget|enps/)
  })

  it('ответ с датами из результата проходит проверку чисел', async () => {
    const answer = 'Данных за декабрь 2024 – ноябрь 2025 нет. Есть только значения на 30 ноября 2025 года.'
    const { ask } = chat(call('get_hr_data', { topic: 'last_year', unit: 'ТОиР' }), text(answer))
    expect((await ask('а за тот же период прошлого года?')).answer).toBe(answer)
  })
})
