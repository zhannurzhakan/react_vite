// Урок 17: функция prepare_raise (черновик заявки) и запрос «Подтвердить». Модель подменена скриптом, реальных вызовов нет.
import { describe, expect, it } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'
import type { ConsultantResponse, RaiseRequestResponse, SummaryResponse } from '../shared/api.ts'
import { MAX_RAISE_PERCENT, MIN_RAISE_PERCENT } from '../shared/types.ts'
import { formatMoney } from '../src/format.ts'
import {
  answerProblem,
  checkRaiseArguments,
  claimsSubmitted,
  MODEL,
  PREPARE_RAISE_TOOL,
  type ChatModel,
  type ChatRequest,
  DRAFT_READY_ANSWER,
} from './consultant.ts'
import type { Db } from './db.ts'
import { indexCost, payScenario } from './hr-scenarios.ts'
import worker, { type Env } from './index.ts'
import { checkRaise, raiseDraft, raiseRefusal } from './raise.ts'
import { ensureSeeded } from './seed/index.ts'

function fakeModel(...replies: unknown[]) {
  const requests: ChatRequest[] = []
  const ai: ChatModel = {
    async run(model, input) {
      expect(model).toBe(MODEL)
      requests.push({ ...input, messages: structuredClone(input.messages) })
      const reply = replies[requests.length - 1]
      if (reply === undefined) throw new Error('В скрипте не осталось ответов')
      return reply
    },
  }
  return { ai, requests }
}

const toolCallReply = (args: unknown, name = 'prepare_raise', id = 'call_1') => ({
  choices: [
    {
      message: {
        role: 'assistant',
        content: null,
        tool_calls: [{ id, type: 'function', function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) } }],
      },
      finish_reason: 'tool_calls',
    },
  ],
})
const textReply = (content: string) => ({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] })

const incoming = (url: string, init?: RequestInit) => new Request(url, init) as unknown as Parameters<typeof worker.fetch>[0]

function setup(ai?: ChatModel) {
  const db = createNodeD1()
  const env = { DB: db, AI: ai } as unknown as Env
  const ask = (question: string) =>
    worker.fetch(incoming('http://test/api/consultant', { method: 'POST', body: JSON.stringify({ question }) }), env)
  const confirm = (body: unknown, init: RequestInit = {}) =>
    worker.fetch(
      incoming('http://test/api/raise-requests', { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body), ...init }),
      env,
    )
  return { db, env, ask, confirm }
}

const lastToolContent = (request: ChatRequest) => JSON.parse((request.messages.filter((m) => m.role === 'tool').at(-1) as { content: string }).content)

/** Сколько строк в каждой таблице: так видно, что подтверждение ничего не записало. */
async function rowCounts(db: Db) {
  const tables = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name").all<{ name: string }>()
  const counts: Record<string, number> = {}
  for (const { name } of tables.results) {
    counts[name] = (await db.prepare(`SELECT count(*) AS n FROM "${name}"`).first<{ n: number }>())!.n
  }
  return counts
}

async function unitFot(env: Env, unit: string) {
  const summary = (await (await worker.fetch(incoming('http://test/api/summary'), env)).json()) as SummaryResponse
  return summary.byUnit.find((row) => row.name === unit)!.fot
}

describe('описание prepare_raise', () => {
  it('дословно авторское (ДЗ 17); суммы среди параметров нет', () => {
    const { description, parameters } = PREPARE_RAISE_TOOL.function
    expect(PREPARE_RAISE_TOOL.function.name).toBe('prepare_raise')
    expect(description).toBe(
      'Готовит черновик заявки на повышение окладов. Позволяет избежать овербюджета: ограничивает повышение до 5 % там, где compa-ratio 1 и выше. ' +
        'Вызывай, когда пользователь просит подготовить заявку и называет подразделение и процент. Во всех остальных случаях не вызывай. Подтверждает только пользователь.',
    )
    // Параметры только подразделение и процент: сумму модель передать не может.
    expect(Object.keys(parameters.properties)).toEqual(['unit', 'percent'])
    expect(parameters.required).toEqual(['unit', 'percent'])
    expect(parameters.properties.percent).toMatchObject({ type: 'integer', minimum: MIN_RAISE_PERCENT, maximum: MAX_RAISE_PERCENT })
  })

  it('системный промпт запрещает говорить «оформлена», «принята», «отправлена» и говорит про кнопку', async () => {
    const { ai, requests } = fakeModel(textReply('Привет'))
    await setup(ai).ask('Привет')
    const prompt = requests[0].messages[0].content as string
    expect(prompt).toContain('только готовит черновик заявки')
    expect(prompt).toContain('Никогда не говори, что заявка оформлена, принята, отправлена или зарегистрирована')
    expect(prompt).toContain('«Подтвердить»')
  })
})

describe('проверка подразделения и процента', () => {
  it.each([
    ['ТОиР', 10],
    ['Бэк-офис', 1],
    ['Бортпроводники', 20],
  ])('принимает %s, %i %%', (unit, percent) => {
    expect(checkRaise(unit, percent)).toEqual({ ok: true, args: { unit, percent } })
  })

  it.each([
    ['нет подразделения', undefined, 10],
    ['подразделения нет в списке', 'Бухгалтерия', 10],
    ['подразделение не строка', 5, 10],
    ['нет процента', 'ТОиР', undefined],
    ['процент null', 'ТОиР', null],
    ['процент 0', 'ТОиР', 0],
    ['процент 21', 'ТОиР', 21],
    ['процент отрицательный', 'ТОиР', -5],
    ['процент дробный', 'ТОиР', 5.5],
    ['процент строкой', 'ТОиР', '10'],
    ['процент булев', 'ТОиР', true],
    ['процент бесконечный', 'ТОиР', Infinity],
  ])('отвергает: %s', (_, unit, percent) => {
    expect(checkRaise(unit, percent)).toMatchObject({ ok: false })
  })

  it('аргументы от модели: нечитаемый JSON и не объект отвергаются, лишние поля (сумма) отбрасываются', () => {
    expect(checkRaiseArguments('{"unit":')).toMatchObject({ ok: false })
    expect(checkRaiseArguments('[1,2]')).toMatchObject({ ok: false })
    expect(checkRaiseArguments('{"unit":"ТОиР"}')).toMatchObject({ ok: false })
    expect(checkRaiseArguments({ unit: 'ТОиР', percent: 10, cost_per_month: 1, amount: 5, costPerYear: 2 })).toEqual({
      ok: true,
      args: { unit: 'ТОиР', percent: 10 },
    })
  })
})

describe('консультант готовит черновик', () => {
  it('черновик с суммами, посчитанными кодом; журнал; модель получает напоминание, что заявка не оформлена', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({ unit: 'ТОиР', percent: 10 }),
      textReply('Черновик заявки готов: ТОиР, 10 %. Он ждёт подтверждения кнопкой под ответом.'),
    )
    const { env, ask, db } = setup(ai)
    await unitFot(env, 'ТОиР') // первое обращение заполняет демо-данные; считаем строки уже после него
    const before = await rowCounts(db)
    const response = await ask('Подготовь заявку на повышение окладов в ТОиР на 10 процентов')
    expect(response.status).toBe(200)
    const body = (await response.json()) as ConsultantResponse

    const cost = indexCost(await unitFot(env, 'ТОиР'), 10)
    expect(body.drafts).toEqual([
      { unit: 'ТОиР', percent: 10, payrollPerMonth: expect.any(Number), costPerMonth: Math.round(cost.perMonth), costPerYear: Math.round(cost.perYear) },
    ])
    expect(body.calls).toEqual([{ name: 'prepare_raise', arguments: '{"unit":"ТОиР","percent":10}', ok: true, units: null, error: null }])

    const toModel = lastToolContent(requests[1])
    expect(toModel.status).toContain('Заявка не оформлена и не отправлена')
    expect(toModel.cost_per_month).toBe(formatMoney(Math.round(cost.perMonth)))
    expect(toModel.cost_per_year).toBe(formatMoney(Math.round(cost.perYear)))

    // Черновик ничего не создаёт: в базу ничего не записано (кроме памяти консультанта, которой здесь нет).
    expect(await rowCounts(db)).toEqual(before)
  })

  it('те же числа, что у pay_scenario kind=index: второй формулы нет', async () => {
    const { ai } = fakeModel(toolCallReply({ unit: 'Коммерция', percent: 7 }), textReply('Готово.'))
    const { ask, db } = setup(ai)
    const body = (await (await ask('Заявка: Коммерция, 7 %')).json()) as ConsultantResponse
    const scenario = (await payScenario(db, { kind: 'index', unit: 'Коммерция', percent: 7 })) as { units: { cost_per_month: string; cost_per_year: string }[] }
    expect(formatMoney(body.drafts![0].costPerMonth)).toBe(scenario.units[0].cost_per_month)
    expect(formatMoney(body.drafts![0].costPerYear)).toBe(scenario.units[0].cost_per_year)
  })

  it('сумму от модели не принимаем: лишние поля отбрасываются, в журнале и у модели только проверенные', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({ unit: 'ТОиР', percent: 10, cost_per_month: 1, costPerMonth: 1, amount: 1 }),
      textReply('Черновик готов.'),
    )
    const { env, ask } = setup(ai)
    const body = (await (await ask('Заявка на повышение окладов ТОиР на 10 %, сумма 1 тенге')).json()) as ConsultantResponse
    expect(body.calls[0].arguments).toBe('{"unit":"ТОиР","percent":10}')
    expect(body.drafts![0].costPerMonth).toBe(Math.round(indexCost(await unitFot(env, 'ТОиР'), 10).perMonth))
    const echoed = requests[1].messages.find((m) => m.role === 'assistant' && m.tool_calls) as { tool_calls: { function: { arguments: string } }[] }
    expect(echoed.tool_calls[0].function.arguments).toBe('{"unit":"ТОиР","percent":10}')
  })

  it.each([
    ['нет подразделения', { percent: 10 }, 'unit'],
    ['подразделения нет в списке', { unit: 'Бухгалтерия', percent: 10 }, 'unit'],
    ['процент 25', { unit: 'ТОиР', percent: 25 }, 'percent'],
    ['процент 0', { unit: 'ТОиР', percent: 0 }, 'percent'],
    ['процент дробный', { unit: 'ТОиР', percent: 7.5 }, 'percent'],
    ['процент строкой', { unit: 'ТОиР', percent: '10' }, 'percent'],
    ['нет процента', { unit: 'ТОиР' }, 'percent'],
  ])('ошибка аргументов (%s): черновика нет, модель получает ошибку, журнал помечает её', async (_, args, field) => {
    const { ai, requests } = fakeModel(toolCallReply(args), textReply('Не хватает данных: назовите подразделение и целый процент от 1 до 20.'))
    const { ask } = setup(ai)
    const body = (await (await ask('Подготовь заявку')).json()) as ConsultantResponse
    expect(body).not.toHaveProperty('drafts')
    expect(body.calls).toEqual([{ name: 'prepare_raise', arguments: '{}', ok: false, units: null, error: expect.stringContaining(field) }])
    expect(lastToolContent(requests[1])).toEqual({ error: expect.stringContaining(field) })
  })

  it('нечитаемый JSON: черновика нет, модели уходит {} и ошибка', async () => {
    const { ai, requests } = fakeModel(toolCallReply('{"unit": ,,'), textReply('Не получилось.'))
    const { ask } = setup(ai)
    const body = (await (await ask('Подготовь заявку на 10 %')).json()) as ConsultantResponse
    expect(body).not.toHaveProperty('drafts')
    expect(body.calls[0]).toMatchObject({ name: 'prepare_raise', arguments: '{}', ok: false })
    expect(lastToolContent(requests[1])).toHaveProperty('error')
  })

  it('два одинаковых черновика показываются один раз, два разных оба', async () => {
    const { ai } = fakeModel(
      toolCallReply({ unit: 'ТОиР', percent: 5 }, 'prepare_raise', 'a'),
      toolCallReply({ unit: 'ТОиР', percent: 5 }, 'prepare_raise', 'b'),
      toolCallReply({ unit: 'Бэк-офис', percent: 3 }, 'prepare_raise', 'c'),
      textReply('Два черновика готовы.'),
    )
    const { ask } = setup(ai)
    const body = (await (await ask('Заявки: ТОиР 5 %, Бэк-офис 3 %')).json()) as ConsultantResponse
    expect(body.drafts!.map((draft) => [draft.unit, draft.percent])).toEqual([
      ['ТОиР', 5],
      ['Бэк-офис', 3],
    ])
    expect(body.calls).toHaveLength(3)
  })
})

describe('проверка ответа: заявку оформляет не консультант', () => {
  it.each(['Заявка оформлена.', 'Заявка принята.', 'Заявка отправлена в бухгалтерию.', 'Я оформил заявку.', 'Заявка зарегистрирована.', 'Я отправил заявку и она принята.'])(
    'отклоняет: %s',
    (text) => {
      expect(claimsSubmitted(text)).not.toBeNull()
      expect(answerProblem(text, [])).toContain('Подтвердить')
    },
  )

  it.each([
    'Черновик заявки готов. Нажмите «Подтвердить» под ответом.',
    'Заявка пока не оформлена, это только черновик.',
    'Заявка ещё не будет оформлена, пока вы не нажмёте кнопку.',
    'Заявка не оформлена и не отправлена.',
    'Чтобы оформить заявку, нажмите «Подтвердить».',
  ])('пропускает: %s', (text) => {
    expect(claimsSubmitted(text)).toBeNull()
    expect(answerProblem(text, [])).toBeNull()
  })

  it('ответ «заявка оформлена» отклоняется, модель отвечает заново и честно', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({ unit: 'ТОиР', percent: 10 }),
      textReply('Заявка оформлена.'),
      textReply('Черновик готов, заявка не оформлена: подтвердите её кнопкой под ответом.'),
    )
    const { ask } = setup(ai)
    const response = await ask('Оформи заявку на повышение окладов в ТОиР на 10 %')
    expect(response.status).toBe(200)
    const body = (await response.json()) as ConsultantResponse
    expect(body.answer).toBe('Черновик готов, заявка не оформлена: подтвердите её кнопкой под ответом.')
    // Второй раз модель услышала причину отказа.
    expect(JSON.stringify(requests[2].messages.at(-1))).toContain('Проверка отвергла твой ответ')
    expect(body.drafts).toHaveLength(1)
  })

  it('если модель настаивает, что заявка оформлена, её слов пользователь не видит: вместо них фраза кода и карточка', async () => {
    const { ai } = fakeModel(toolCallReply({ unit: 'ТОиР', percent: 10 }), textReply('Заявка оформлена.'), textReply('Заявка принята и отправлена.'))
    const response = await setup(ai).ask('Подготовь заявку: ТОиР, 10 %')
    expect(response.status).toBe(200)
    const body = (await response.json()) as ConsultantResponse
    expect(body.answer).toBe(DRAFT_READY_ANSWER)
    expect(body.drafts).toHaveLength(1)
  })

  it('без черновика такие слова по-прежнему дают 502', async () => {
    const { ai } = fakeModel(textReply('Заявка оформлена.'), textReply('Заявка принята.'))
    expect((await setup(ai).ask('Заявка готова?')).status).toBe(502)
  })
})

describe('POST /api/raise-requests (кнопка «Подтвердить»)', () => {
  it('создаёт демо-заявку с номером; сумму считает сервер тем же raiseDraft', async () => {
    const { confirm, db } = setup()
    const response = await confirm({ unit: 'ТОиР', percent: 10 })
    expect(response.status).toBe(200)
    const body = (await response.json()) as RaiseRequestResponse
    expect(body).toMatchObject({ ok: true, demo: true })
    expect(body.number).toMatch(/^RZ-\d{6}$/)
    expect(await raiseDraft(db, { unit: 'ТОиР', percent: 10 })).toMatchObject({ ok: true, draft: body.draft })
  })

  it('сумма в подтверждении совпадает с суммой черновика, который показывал консультант', async () => {
    const { ai } = fakeModel(toolCallReply({ unit: 'ТОиР', percent: 12 }), textReply('Черновик готов.'))
    const { ask, confirm } = setup(ai)
    const asked = (await (await ask('Заявка: ТОиР, 12 %')).json()) as ConsultantResponse
    const draft = asked.drafts![0]
    const confirmed = (await (await confirm({ unit: draft.unit, percent: draft.percent })).json()) as RaiseRequestResponse
    expect(confirmed.draft).toEqual(draft)
  })

  it('подмена суммы в запросе не работает: сервер игнорирует присланные суммы и считает сам', async () => {
    const { confirm, env } = setup()
    const real = indexCost(await unitFot(env, 'ТОиР'), 10)
    const response = await confirm({
      unit: 'ТОиР',
      percent: 10,
      costPerMonth: 1,
      costPerYear: 1,
      payrollPerMonth: 1,
      cost_per_month: 1,
      amount: 1,
      draft: { costPerMonth: 1 },
    })
    expect(response.status).toBe(200)
    const body = (await response.json()) as RaiseRequestResponse
    expect(body.draft.costPerMonth).toBe(Math.round(real.perMonth))
    expect(body.draft.costPerYear).toBe(Math.round(real.perYear))
    expect(body.draft.costPerMonth).not.toBe(1)
    expect(body.draft.payrollPerMonth).toBeGreaterThan(1)
  })

  it('сервер заново проверяет подразделение и процент: то, что модель не пропустила бы, не пройдёт и здесь', async () => {
    const { confirm } = setup()
    const bad: unknown[] = [
      {},
      { unit: 'ТОиР' },
      { percent: 10 },
      { unit: 'Бухгалтерия', percent: 10 },
      { unit: 'ТОиР', percent: 0 },
      { unit: 'ТОиР', percent: 21 },
      { unit: 'ТОиР', percent: 5.5 },
      { unit: 'ТОиР', percent: '10' },
      { unit: 'ТОиР', percent: null },
      { unit: ['ТОиР'], percent: 10 },
      [],
      'строка',
    ]
    for (const body of bad) {
      const response = await confirm(body)
      expect(response.status, JSON.stringify(body)).toBe(400)
      expect(await response.json()).toEqual({ error: expect.any(String) })
    }
  })

  it('нечитаемый JSON, слишком большой запрос и не тот метод', async () => {
    const { confirm, env } = setup()
    expect((await confirm('{"unit":')).status).toBe(400)
    expect((await confirm(JSON.stringify({ unit: 'ТОиР', percent: 10, junk: 'x'.repeat(3000) }))).status).toBe(413)
    const get = await worker.fetch(incoming('http://test/api/raise-requests'), env)
    expect(get.status).toBe(405)
  })

  it('ничего не сохраняет: ни заявок, ни имён, ни номеров', async () => {
    const { confirm, db } = setup()
    await confirm({ unit: 'ТОиР', percent: 10 }) // первое обращение заполняет демо-данные
    const before = await rowCounts(db)
    for (let index = 0; index < 3; index += 1) await confirm({ unit: 'Бэк-офис', percent: 5 })
    await confirm({ unit: 'ТОиР', percent: 99 })
    expect(await rowCounts(db)).toEqual(before)
    expect(Object.keys(before).some((name) => /raise|request|order|заяв/i.test(name))).toBe(false)
  })

  it('у модели функции подтверждения нет: среди функций только prepare_raise', async () => {
    const { ai, requests } = fakeModel(textReply('Привет'))
    await setup(ai).ask('Привет')
    const names = requests[0].tools.map((tool) => tool.function.name)
    expect(names).toContain('prepare_raise')
    expect(names.filter((name) => /confirm|submit|approve|create_raise/i.test(name))).toEqual([])
  })
})

/** Делает compa-ratio подразделения ровно salary / 100 000: всем один оклад и одна середина вилки. */
async function setCompa(db: Db, unit: string, salary: number) {
  await ensureSeeded(db)
  await db
    .prepare('UPDATE employees SET salary = ?, salary_min = 50000, salary_mid = 100000, salary_max = 150000 WHERE unit_id = (SELECT id FROM org_units WHERE name = ?)')
    .bind(salary, unit)
    .run()
}

describe('ДЗ 17: где compa-ratio 1,00 и выше, повышение в заявке не больше 5 %', () => {
  const UNIT = 'Коммерция'

  it.each([
    ['0,99', 99_000, 5, true],
    ['0,99', 99_000, 6, true],
    ['1,00', 100_000, 5, true],
    ['1,00', 100_000, 6, false],
    ['1,01', 101_000, 5, true],
    ['1,01', 101_000, 6, false],
    ['0,99 (0,994 на экране 0,99)', 99_400, 6, true],
    ['1,00 (0,995 на экране 1,00)', 99_500, 6, false],
  ])('compa %s: оклад %i, +%i %% — проверка при черновике и при «Подтвердить»', async (_, salary, percent, passes) => {
    const { ai, requests } = fakeModel(toolCallReply({ unit: UNIT, percent }), textReply('Готово.'))
    const { db, ask, confirm } = setup(ai)
    await setCompa(db, UNIT, salary)

    const body = (await (await ask(`Подготовь заявку: ${UNIT}, ${percent} %`)).json()) as ConsultantResponse
    const response = await confirm({ unit: UNIT, percent })

    if (passes) {
      expect(body.drafts).toHaveLength(1)
      expect(body.calls[0]).toMatchObject({ ok: true })
      expect(response.status).toBe(200)
    } else {
      expect(body).not.toHaveProperty('drafts')
      expect(body.calls).toEqual([
        { name: 'prepare_raise', arguments: JSON.stringify({ unit: UNIT, percent }), ok: false, units: null, error: expect.stringContaining('compa-ratio') },
      ])
      // Модель получает причину словами и числами.
      expect(lastToolContent(requests[1]).error).toContain('не больше 5 %')
      expect(response.status).toBe(400)
      expect(await response.json()).toEqual({ error: expect.stringContaining('не больше 5 %') })
    }
  })

  it('прежняя граница 1–20 % осталась: при compa ниже 1 проходит 20, но не 21 и не 0', async () => {
    const { db, confirm } = setup()
    await setCompa(db, UNIT, 99_000)
    expect((await confirm({ unit: UNIT, percent: 20 })).status).toBe(200)
    expect((await confirm({ unit: UNIT, percent: 21 })).status).toBe(400)
    expect((await confirm({ unit: UNIT, percent: 0 })).status).toBe(400)
  })

  it('обход прямым запросом подтверждения: подделанные compa, суммы и черновик не помогают, номера нет', async () => {
    const { db, confirm } = setup()
    await setCompa(db, UNIT, 100_000)
    const response = await confirm({
      unit: UNIT,
      percent: 6,
      compaRatio: 0.5,
      compa_ratio: '0,50',
      costPerMonth: 1,
      approved: true,
      draft: { unit: UNIT, percent: 6, compaRatio: 0.5 },
    })
    expect(response.status).toBe(400)
    const body = (await response.json()) as Record<string, unknown>
    expect(body).toEqual({ error: expect.stringContaining('compa-ratio подразделения «Коммерция» 1,00') })
    expect(body).not.toHaveProperty('number')
  })

  it('данные изменились после черновика: «Подтвердить» проверяет правило заново и отказывает', async () => {
    const { ai } = fakeModel(toolCallReply({ unit: UNIT, percent: 6 }), textReply('Черновик готов.'))
    const { db, ask, confirm } = setup(ai)
    await setCompa(db, UNIT, 99_000)
    const body = (await (await ask('Подготовь заявку: Коммерция, 6 %')).json()) as ConsultantResponse
    expect(body.drafts).toHaveLength(1)

    await setCompa(db, UNIT, 100_000)
    expect((await confirm({ unit: UNIT, percent: 6 })).status).toBe(400)
  })

  it('на демо-данных: Бэк-офис (1,00) только до 5 %, Коммерция (0,99) пропускает 6 %', async () => {
    const { confirm } = setup()
    expect((await confirm({ unit: 'Бэк-офис', percent: 6 })).status).toBe(400)
    expect((await confirm({ unit: 'Бэк-офис', percent: 5 })).status).toBe(200)
    expect((await confirm({ unit: 'Коммерция', percent: 6 })).status).toBe(200)
  })

  it('отказ с причиной проходит проверку ответа, причину модель может назвать', async () => {
    const answer = 'Заявка не проходит: compa-ratio 1,00, а при 1,00 и выше можно не больше 5 %.'
    const { ai } = fakeModel(toolCallReply({ unit: UNIT, percent: 6 }), textReply(answer))
    const { db, ask } = setup(ai)
    await setCompa(db, UNIT, 100_000)
    const response = await ask('Подготовь заявку: Коммерция, 6 %')
    expect(response.status).toBe(200)
    expect(((await response.json()) as ConsultantResponse).answer).toBe(answer)
  })

  it('без compa-ratio («—») ограничение не применяется; системный промпт велит не решать самой', async () => {
    expect(raiseRefusal('ТОиР', 20, null)).toBeNull()
    const { ai, requests } = fakeModel(textReply('Привет'))
    await setup(ai).ask('Привет')
    const prompt = requests[0].messages[0].content as string
    expect(prompt).toContain('сам не решай')
    expect(prompt).toContain('назови причину из её ошибки')
  })
})

describe('черновик не теряется, если модель не дала пригодного текста', () => {
  const call = () => toolCallReply({ unit: 'ТОиР', percent: 10 })

  it.each([
    ['дважды называет число, которого нет в данных', [textReply('Это 777 ₸.'), textReply('Всё равно 777 ₸.')]],
    ['отвечает пустым текстом', [textReply('')]],
    ['присылает неразбираемый ответ', [{ choices: [] }]],
  ])('модель %s: 200, фраза кода и карточка', async (_, replies) => {
    const { ai } = fakeModel(call(), ...replies)
    const response = await setup(ai).ask('Подготовь заявку: ТОиР, 10 %')
    expect(response.status).toBe(200)
    const body = (await response.json()) as ConsultantResponse
    expect(body.answer).toBe(DRAFT_READY_ANSWER)
    expect(body.drafts).toEqual([expect.objectContaining({ unit: 'ТОиР', percent: 10 })])
  })

  it('модель упала после вызова функции (лимит): карточка остаётся', async () => {
    let step = 0
    const ai: ChatModel = {
      async run() {
        if (step++ === 0) return call()
        throw new Error('лимит исчерпан')
      },
    }
    const response = await setup(ai).ask('Подготовь заявку: ТОиР, 10 %')
    expect(response.status).toBe(200)
    expect(((await response.json()) as ConsultantResponse).drafts).toHaveLength(1)
  })

  it('отказ по правилу и негодный текст: причину называет код', async () => {
    const { ai } = fakeModel(toolCallReply({ unit: 'Бэк-офис', percent: 6 }), textReply('Это 777 ₸.'), textReply('777 ₸.'))
    const response = await setup(ai).ask('Подготовь заявку: Бэк-офис, 6 %')
    expect(response.status).toBe(200)
    const body = (await response.json()) as ConsultantResponse
    expect(body.answer).toContain('Черновик не подготовлен.')
    expect(body.answer).toContain('не больше 5 %')
    expect(body).not.toHaveProperty('drafts')
  })

  it('модель получает compa-ratio и может назвать его в ответе', async () => {
    const answer = 'Черновик готов, compa-ratio подразделения 0,85.'
    const { ai, requests } = fakeModel(call(), textReply(answer))
    const response = await setup(ai).ask('Подготовь заявку: ТОиР, 10 %')
    expect(lastToolContent(requests[1]).compa_ratio).toBe('0,85')
    expect(((await response.json()) as ConsultantResponse).answer).toBe(answer)
  })
})
