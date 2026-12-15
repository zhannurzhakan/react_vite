import { describe, expect, it } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'
import type { ReseedResponse, SummaryResponse } from '../shared/api.ts'
import {
  averageHeadcount,
  averageSalaryOn,
  compaRatioOn,
  fotOn,
  headcountOn,
  monthEnd,
  periodMonths,
  voluntaryTerminationsIn,
  voluntaryTurnover,
} from '../shared/metrics.ts'
import worker, { type Env } from './index.ts'
import { DEFAULT_SEED, generateDataset } from './seed/generate.ts'

const KEY = 'test-key'

// В Worker запрос приходит с данными Cloudflare (IncomingRequestCfProperties), в тесте их нет.
const incoming = (url: string, init?: RequestInit) =>
  new Request(url, init) as unknown as Parameters<typeof worker.fetch>[0]

// Настоящий D1 здесь заменён SQLite в памяти; Worker видит тот же интерфейс.
// По умолчанию секрет задан; setup({}) проверяет окружение без секрета.
function setup({ secret }: { secret?: string } = { secret: KEY }) {
  const db = createNodeD1()
  const env = { DB: db, RESET_KEY: secret } as unknown as Env
  const call = (path: string, init?: RequestInit) => worker.fetch(incoming(`http://test${path}`, init), env)
  return { db, call }
}

const count = async (db: ReturnType<typeof createNodeD1>, table: string) =>
  (await db.prepare(`SELECT count(*) AS n FROM ${table}`).first<{ n: number }>())?.n

describe('GET /api/summary', () => {
  it('на пустой базе сам создаёт данные и отдаёт сводку', async () => {
    const { db, call } = setup()
    const response = await call('/api/summary')
    expect(response.status).toBe(200)
    expect(await count(db, 'employees')).toBe(200)

    const body = (await response.json()) as SummaryResponse
    expect(body.period).toEqual({ from: '2025-12', to: '2026-11', months: 12, asOf: '2026-11-30' })
    expect(body.byUnit.map((unit) => unit.name)).toEqual([
      'Бортпроводники',
      'Наземная служба',
      'ТОиР',
      'Коммерция',
      'Бэк-офис',
    ])
    expect(body.selected).toMatchObject({ unitId: null, name: 'Вся компания' })
    expect(body.selected.metrics).toEqual(body.total)
  })

  it('числа совпадают с формулами из shared/metrics, посчитанными по сотрудникам', async () => {
    const { call } = setup()
    const body = (await (await call('/api/summary')).json()) as SummaryResponse
    const { employees, snapshots } = generateDataset(DEFAULT_SEED)
    const asOf = monthEnd('2026-11')
    const months = periodMonths('2026-11')

    const expected = (own: typeof employees, unitIds: number[]) => {
      const averages = unitIds.map((id) =>
        averageHeadcount(snapshots.filter((s) => s.unit_id === id).map((s) => s.headcount)),
      )
      return {
        headcount: headcountOn(own, asOf),
        fot: fotOn(own, asOf),
        averageSalary: averageSalaryOn(own, asOf),
        compaRatio: compaRatioOn(own, asOf),
        voluntaryTurnover: voluntaryTurnover(voluntaryTerminationsIn(own, months), averages.reduce((a, b) => a + b, 0)),
      }
    }
    const check = (actual: SummaryResponse['total'], want: ReturnType<typeof expected>) => {
      expect(actual.headcount).toBe(want.headcount)
      expect(actual.fot).toBe(want.fot)
      expect(actual.averageSalary).toBeCloseTo(want.averageSalary as number, 6)
      expect(actual.compaRatio).toBeCloseTo(want.compaRatio as number, 9)
      expect(actual.voluntaryTurnover).toBeCloseTo(want.voluntaryTurnover as number, 9)
    }

    for (const unit of body.byUnit) {
      check(unit, expected(employees.filter((e) => e.unit_id === unit.id), [unit.id]))
    }
    check(body.total, expected(employees, body.byUnit.map((unit) => unit.id)))
  })

  it('динамика: метрики на конец предыдущего месяца совпадают с формулами', async () => {
    const { call } = setup()
    const { employees } = generateDataset(DEFAULT_SEED)
    const before = monthEnd('2026-10')

    const company = (await (await call('/api/summary')).json()) as SummaryResponse
    expect(company.previous.asOf).toBe(before)
    expect(company.previous.metrics.headcount).toBe(headcountOn(employees, before))
    expect(company.previous.metrics.fot).toBe(fotOn(employees, before))
    expect(company.previous.metrics.averageSalary).toBeCloseTo(averageSalaryOn(employees, before) as number, 6)
    expect(company.previous.metrics.compaRatio).toBeCloseTo(compaRatioOn(employees, before) as number, 9)

    const unit = (await (await call('/api/summary?unit=3')).json()) as SummaryResponse
    const own = employees.filter((e) => e.unit_id === 3)
    expect(unit.previous.metrics.headcount).toBe(headcountOn(own, before))
    expect(unit.previous.metrics.compaRatio).toBeCloseTo(compaRatioOn(own, before) as number, 9)
  })

  it('фильтр по подразделению меняет карточки, но не таблицу', async () => {
    const { call } = setup()
    const all = (await (await call('/api/summary')).json()) as SummaryResponse
    const mro = (await (await call('/api/summary?unit=3')).json()) as SummaryResponse
    expect(mro.selected).toMatchObject({ unitId: 3, name: 'ТОиР' })
    const { id, name, ...mroMetrics } = all.byUnit.find((unit) => unit.id === 3)!
    expect([id, name]).toEqual([3, 'ТОиР'])
    expect(mro.selected.metrics).toEqual(mroMetrics)
    expect(mro.byUnit).toEqual(all.byUnit)
    expect(mro.selected.metrics.compaRatio).toBeCloseTo(0.85, 1)
  })

  it('отвергает неверное подразделение до обращения к базе и не даёт SQL-инъекции', async () => {
    const { db, call } = setup()
    expect((await call('/api/summary?unit=abc')).status).toBe(400)
    expect((await call('/api/summary?unit=' + encodeURIComponent('1; DROP TABLE employees'))).status).toBe(400)
    expect((await call('/api/summary?unit=1.5')).status).toBe(400)
    expect((await call('/api/summary?unit=-1')).status).toBe(400)
    expect((await call('/api/summary?unit=99')).status).toBe(404)
    expect((await call('/api/summary?unit=all')).status).toBe(200)
    expect(await count(db, 'employees')).toBe(200)
  })

  it('два одновременных запроса к пустой базе не дублируют данные', async () => {
    const { db, call } = setup()
    const responses = await Promise.all([call('/api/summary'), call('/api/summary'), call('/api/summary?unit=2')])
    expect(responses.map((response) => response.status)).toEqual([200, 200, 200])
    expect(await count(db, 'employees')).toBe(200)
    expect(await count(db, 'monthly_snapshots')).toBe(60)
  })

  it('принимает только GET', async () => {
    const { call } = setup()
    expect((await call('/api/summary', { method: 'POST' })).status).toBe(405)
  })
})

describe('POST /api/admin/reseed', () => {
  const post = (key?: string, body?: unknown): RequestInit => ({
    method: 'POST',
    headers: key === undefined ? {} : { 'X-Reset-Key': key },
    body: body === undefined ? undefined : JSON.stringify(body),
  })

  it('без ключа и с неверным ключом отвечает 403 и ничего не меняет', async () => {
    const { db, call } = setup()
    expect((await call('/api/admin/reseed', post())).status).toBe(403)
    expect((await call('/api/admin/reseed', post('wrong'))).status).toBe(403)
    expect((await call('/api/admin/reseed', post(''))).status).toBe(403)
    expect(await count(db, 'employees')).toBe(0)
  })

  it('если секрет не задан в окружении, закрыто для всех, даже с пустым ключом', async () => {
    const { db, call } = setup({})
    expect((await call('/api/admin/reseed', post(KEY))).status).toBe(403)
    expect((await call('/api/admin/reseed', post(''))).status).toBe(403)
    expect(await count(db, 'employees')).toBe(0)
  })

  it('с верным ключом пересоздаёт данные; seed можно задать', async () => {
    const { db, call } = setup()
    await call('/api/summary')
    const before = (await db.prepare('SELECT * FROM employees ORDER BY employee_no').all()).results

    const response = await call('/api/admin/reseed', post(KEY, { seed: 77 }))
    expect(response.status).toBe(200)
    expect((await response.json()) as ReseedResponse).toEqual({ ok: true, seed: 77, employees: 200, snapshots: 60 })
    expect(await count(db, 'employees')).toBe(200)
    expect((await db.prepare('SELECT * FROM employees ORDER BY employee_no').all()).results).not.toEqual(before)
  })

  it('без seed выбирает случайный и не плодит записи', async () => {
    const { db, call } = setup()
    const first = (await (await call('/api/admin/reseed', post(KEY))).json()) as ReseedResponse
    const second = (await (await call('/api/admin/reseed', post(KEY, {}))).json()) as ReseedResponse
    expect(Number.isSafeInteger(first.seed)).toBe(true)
    expect(first.seed).not.toBe(second.seed)
    expect(await count(db, 'employees')).toBe(200)
  })

  it('проверяет тело запроса', async () => {
    const { call } = setup()
    expect((await call('/api/admin/reseed', post(KEY, { seed: 1.5 }))).status).toBe(400)
    expect((await call('/api/admin/reseed', post(KEY, { seed: '5' }))).status).toBe(400)
    const broken = await call('/api/admin/reseed', { method: 'POST', headers: { 'X-Reset-Key': KEY }, body: '{' })
    expect(broken.status).toBe(400)
    const huge = await call('/api/admin/reseed', { method: 'POST', headers: { 'X-Reset-Key': KEY }, body: 'x'.repeat(2000) })
    expect(huge.status).toBe(413)
  })

  it('принимает только POST', async () => {
    const { call } = setup()
    expect((await call('/api/admin/reseed')).status).toBe(405)
  })
})

describe('остальные маршруты', () => {
  it('POST /api/import отвечает 501, другие методы 405', async () => {
    const { call } = setup()
    expect((await call('/api/import', { method: 'POST', body: 'a,b' })).status).toBe(501)
    expect((await call('/api/import')).status).toBe(405)
  })

  it('health, неизвестный путь, нет таблиц', async () => {
    const { call } = setup()
    expect(await (await call('/api/health')).json()).toEqual({ ok: true, units: 0 })
    expect((await call('/api/nope')).status).toBe(404)

    const empty = { DB: { prepare: () => { throw new Error('no such table') } } } as unknown as Env
    const response = await worker.fetch(incoming('http://test/api/health'), empty)
    expect(response.status).toBe(503)
  })

  it('ошибка базы в сводке даёт общий 500 без подробностей', async () => {
    const broken = { DB: { prepare: () => { throw new Error('secret table name leaked') } } } as unknown as Env
    const silent = console.error
    console.error = () => {}
    const response = await worker.fetch(incoming('http://test/api/summary'), broken)
    console.error = silent
    expect(response.status).toBe(500)
    expect(JSON.stringify(await response.json())).not.toContain('leaked')
  })
})
