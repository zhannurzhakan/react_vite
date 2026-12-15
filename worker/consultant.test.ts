import { describe, expect, it, vi } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'
import { createRestAi } from '../dev/node-ai.ts'
import type { ConsultantResponse, SummaryResponse } from '../shared/api.ts'
import { compaSeverity, turnoverSeverity } from '../shared/rules.ts'
import { UNIT_NAMES } from '../shared/types.ts'
import { formatMoney, formatNumber, formatPercent, formatRatio } from '../src/format.ts'
import {
  answerProblem,
  checkArguments,
  type ChatMessage,
  type ChatModel,
  type ChatRequest,
  FIND_UNITS_TOOL,
  MODEL,
  UNAVAILABLE,
} from './consultant.ts'
import worker, { type Env } from './index.ts'

// Модель подменена скриптом: на каждый вызов отдаёт следующий заготовленный ответ. Реальных вызовов нет.
function fakeModel(...replies: (unknown | Error)[]) {
  const requests: ChatRequest[] = []
  const ai: ChatModel = {
    async run(model, input) {
      expect(model).toBe(MODEL)
      // Копия: цикл дописывает сообщения в тот же массив.
      requests.push({ ...input, messages: structuredClone(input.messages) })
      const reply = replies[requests.length - 1]
      if (reply === undefined) throw new Error('В скрипте не осталось ответов')
      if (reply instanceof Error) throw reply
      return reply
    },
  }
  return { ai, requests }
}

// Ответы в формате модели: choices[0].message, arguments — JSON-строка.
const toolCallReply = (args: unknown, name = 'find_units', id = 'call_1') => ({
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
const textReply = (content: string) => ({
  choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }],
})

const incoming = (url: string, init?: RequestInit) =>
  new Request(url, init) as unknown as Parameters<typeof worker.fetch>[0]

function setup(ai?: ChatModel) {
  const db = createNodeD1()
  const env = { DB: db, AI: ai } as unknown as Env
  const ask = (question: unknown) =>
    worker.fetch(
      incoming('http://test/api/consultant', { method: 'POST', body: JSON.stringify({ question }) }),
      env,
    )
  return { db, env, ask }
}

const toolMessages = (request: ChatRequest) => request.messages.filter((message) => message.role === 'tool')
const lastToolContent = (request: ChatRequest) => JSON.parse((toolMessages(request).at(-1) as { content: string }).content)

describe('POST /api/consultant', () => {
  it('отдаёт модели функцию в формате Workers AI и пересказывает результат', async () => {
    const { ai, requests } = fakeModel(toolCallReply({}), textReply('Самая высокая текучесть в ТОиР.'))
    const { ask } = setup(ai)
    const response = await ask('Где самая высокая текучесть?')
    expect(response.status).toBe(200)

    const first = requests[0]
    expect(first.tools).toEqual([FIND_UNITS_TOOL])
    expect(first.tools[0].type).toBe('function')
    expect(first.tools[0].function.name).toBe('find_units')
    expect(first.tools[0].function.description).toBe(
      'Возвращает показатели подразделений SAMGAU: численность, текучесть, средний оклад, compa-ratio. ' +
        'Вызывай всегда, когда пользователь спрашивает о цифрах, подразделениях, текучести, окладах или о проблемных местах. ' +
        'Не вызывай для приветствий. Оба фильтра необязательны: без них вернёт все подразделения',
    )
    expect(first.tools[0].function.parameters).not.toHaveProperty('required')
    expect(first.messages.map((message) => message.role)).toEqual(['system', 'user'])
    expect(first.tool_choice).toBe('auto')

    // Второй запрос: ответ модели с вызовом и результат функции с тем же id.
    const second = requests[1].messages
    expect(second.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'tool'])
    const assistant = second[2] as Extract<ChatMessage, { role: 'assistant' }>
    expect(assistant.tool_calls).toEqual([
      { id: 'call_1', type: 'function', function: { name: 'find_units', arguments: '{}' } },
    ])
    expect((second[3] as { tool_call_id: string }).tool_call_id).toBe('call_1')

    const body = (await response.json()) as ConsultantResponse
    expect(body.answer).toBe('Самая высокая текучесть в ТОиР.')
    expect(body.calls).toEqual([{ name: 'find_units', arguments: '{}', ok: true, units: 5, error: null }])
  })

  it('отдаёт модели те же цифры, что дашборд (getSummary)', async () => {
    const { ai, requests } = fakeModel(toolCallReply({}), textReply('Готово.'))
    const { ask, env } = setup(ai)
    await ask('Покажи все подразделения')

    const result = lastToolContent(requests[1])
    const summary = (await (await worker.fetch(incoming('http://test/api/summary'), env)).json()) as SummaryResponse
    expect(result.found).toBe(summary.byUnit.length)
    expect(result.period).toEqual({ from: summary.period.from, to: summary.period.to, as_of: summary.period.asOf })
    for (const [index, unit] of summary.byUnit.entries()) {
      const row = result.units[index]
      expect(row.name).toBe(unit.name)
      // Те же строки, что рисует дашборд: по-русски, с запятой.
      expect(row.headcount).toBe(formatNumber(unit.headcount))
      expect(row.voluntary_turnover).toBe(formatPercent(Math.round((unit.voluntaryTurnover as number) * 10) / 10))
      expect(row.average_salary).toBe(formatMoney(Math.round(unit.averageSalary as number)))
      expect(row.compa_ratio).toBe(formatRatio(unit.compaRatio))
      expect(`${row.voluntary_turnover}${row.average_salary}${row.compa_ratio}`).not.toMatch(/\d\.\d/)
    }
    // Итог по компании: те же строки, что в карточках дашборда.
    const total = summary.total
    expect(result.company_total).toMatchObject({
      headcount: formatNumber(total.headcount),
      voluntary_turnover: formatPercent(total.voluntaryTurnover),
      compa_ratio: formatRatio(total.compaRatio),
    })
    // Флаги демо-правил совпадают с подсветкой на дашборде (shared/rules.ts).
    for (const [index, unit] of summary.byUnit.entries()) {
      expect(result.units[index].turnover_above_demo_rule).toBe(turnoverSeverity(unit.voluntaryTurnover) === 'danger')
      expect(result.units[index].compa_below_demo_rule).toBe(compaSeverity(unit.compaRatio) === 'warning')
    }
    expect(result.units.map((u: { name: string; turnover_above_demo_rule: boolean }) => [u.name, u.turnover_above_demo_rule])).toContainEqual(['Наземная служба', true])
    expect(result.units.map((u: { name: string; compa_below_demo_rule: boolean }) => [u.name, u.compa_below_demo_rule])).toContainEqual(['ТОиР', true])
    // Пороги приходят вместе с цифрами, и названы учебными.
    expect(result.demo_rules).toMatchObject({ turnover_above: formatPercent(20), compa_ratio_below: '0,90' })
  })

  it('фильтрует по подразделению и по минимальной текучести', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({ unit: 'ТОиР' }),
      toolCallReply({ min_turnover: 0 }, 'find_units', 'call_2'),
      toolCallReply({ min_turnover: 1000 }, 'find_units', 'call_3'),
      textReply('Ок.'),
    )
    const { ask } = setup(ai)
    const body = (await (await ask('Что по ТОиР?')).json()) as ConsultantResponse

    expect(lastToolContent(requests[1]).units.map((u: { name: string }) => u.name)).toEqual(['ТОиР'])
    expect(body.calls.map((call) => call.units)).toEqual([1, 5, 0])
    expect(body.calls.map((call) => call.arguments)).toEqual(['{"unit":"ТОиР"}', '{"min_turnover":0}', '{"min_turnover":1000}'])
    // Ничего не нашлось: не ошибка, а пустой список.
    expect(body.calls[2]).toMatchObject({ ok: true, units: 0, error: null })
    // Итог по компании остаётся при любом фильтре, даже если подразделений не нашлось.
    expect(lastToolContent(requests[3]).company_total.headcount).toBe('170')
    expect(lastToolContent(requests[3]).found).toBe(0)
  })

  it('если функцию не вызывали, журнал пуст', async () => {
    const { ai, requests } = fakeModel(textReply('Здравствуйте! Спросите про подразделения.'))
    const { ask } = setup(ai)
    const body = (await (await ask('Привет')).json()) as ConsultantResponse
    expect(body).toEqual({ answer: 'Здравствуйте! Спросите про подразделения.', calls: [] })
    expect(requests).toHaveLength(1)
  })

  it('нечитаемые аргументы не уходят назад модели: подменяются на {}, модель получает ошибку', async () => {
    const { ai, requests } = fakeModel(toolCallReply('{"unit": ТОиР,,'), textReply('Не вышло.'))
    const { ask } = setup(ai)
    const body = (await (await ask('Покажи ТОиР')).json()) as ConsultantResponse

    const echoed = (requests[1].messages[2] as Extract<ChatMessage, { role: 'assistant' }>).tool_calls?.[0]
    expect(echoed?.function.arguments).toBe('{}')
    expect(JSON.stringify(requests[1].messages)).not.toContain('ТОиР,,')
    expect(lastToolContent(requests[1])).toEqual({ error: 'Аргументы не читаются как JSON' })
    expect(body.calls).toEqual([
      { name: 'find_units', arguments: '{}', ok: false, units: null, error: 'Аргументы не читаются как JSON' },
    ])
  })

  it.each([
    ['unit вне списка', { unit: 'Отдел кадров' }, 'unit должен быть одним из'],
    ['unit не строка', { unit: 5 }, 'unit должен быть одним из'],
    ['нечисловой min_turnover', { min_turnover: 'много' }, 'min_turnover должен быть числом'],
    ['число строкой', { min_turnover: '15' }, 'min_turnover должен быть числом'],
    ['аргументы — массив', [1, 2], 'Аргументы должны быть JSON-объектом'],
  ])('отвергает: %s', async (_name, args, message) => {
    const { ai, requests } = fakeModel(toolCallReply(args), textReply('Ок.'))
    const { ask } = setup(ai)
    const body = (await (await ask('вопрос')).json()) as ConsultantResponse

    expect(body.calls[0]).toMatchObject({ ok: false, units: null, arguments: '{}' })
    expect(body.calls[0].error).toContain(message)
    expect(lastToolContent(requests[1]).error).toContain(message)
    // Отвергнутое значение назад не уходит.
    expect((requests[1].messages[2] as Extract<ChatMessage, { role: 'assistant' }>).tool_calls?.[0].function.arguments).toBe('{}')
  })

  it('неизвестная функция отвергается и не выполняется', async () => {
    const { ai, requests } = fakeModel(toolCallReply({ id: 1 }, 'delete_everything'), textReply('Ок.'))
    const { ask } = setup(ai)
    const body = (await (await ask('вопрос')).json()) as ConsultantResponse
    expect(body.calls[0]).toMatchObject({ name: 'delete_everything', ok: false, units: null })
    expect(lastToolContent(requests[1]).error).toContain('Такой функции нет')
  })

  it('не даёт крутить цикл бесконечно: последний круг идёт с tool_choice none', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({}),
      toolCallReply({}, 'find_units', 'call_2'),
      toolCallReply({}, 'find_units', 'call_3'),
      textReply('Итог.'),
    )
    const { ask } = setup(ai)
    const body = (await (await ask('вопрос')).json()) as ConsultantResponse
    expect(requests.map((request) => request.tool_choice)).toEqual(['auto', 'auto', 'auto', 'none'])
    expect(body.answer).toBe('Итог.')
  })

  it('исчерпанный лимит: «временно недоступен» без подробностей', async () => {
    const secret = '4006: you have used up your daily free allocation of 10,000 neurons'
    const { ai } = fakeModel(new Error(secret))
    const { ask } = setup(ai)
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const response = await ask('Привет')
    spy.mockRestore()

    expect(response.status).toBe(503)
    const text = await response.text()
    expect(JSON.parse(text)).toEqual({ error: UNAVAILABLE })
    expect(UNAVAILABLE).toBe('Консультант временно недоступен')
    expect(text).not.toContain('neurons')
  })

  it('без binding AI: «временно недоступен»', async () => {
    const response = await setup(undefined).ask('Привет')
    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ error: UNAVAILABLE })
  })

  it('непонятный ответ модели: 502, а не падение', async () => {
    for (const reply of [{}, { choices: [] }, textReply('   ')]) {
      const response = await setup(fakeModel(reply).ai).ask('Привет')
      expect(response.status).toBe(502)
    }
  })

  describe('проверка вопроса', () => {
    it('до 500 символов проходит, длиннее отвергается без обращения к модели', async () => {
      const { ai, requests } = fakeModel(textReply('Ок.'))
      const { ask } = setup(ai)
      expect((await ask('а'.repeat(500))).status).toBe(200)
      // Эмодзи считается одним символом.
      expect((await setup(fakeModel(textReply('Ок.')).ai).ask('😀'.repeat(500))).status).toBe(200)

      const tooLong = await ask('а'.repeat(501))
      expect(tooLong.status).toBe(400)
      expect(await tooLong.json()).toEqual({ error: 'Вопрос длиннее 500 символов' })
      expect(requests).toHaveLength(1)
    })

    it.each([[''], ['   '], [null], [42], [undefined]])('пустой или не строка (%j): 400', async (question) => {
      const { ai, requests } = fakeModel(textReply('Ок.'))
      expect((await setup(ai).ask(question)).status).toBe(400)
      expect(requests).toHaveLength(0)
    })

    it('не JSON и слишком большое тело, чужой метод', async () => {
      const { env } = setup(fakeModel(textReply('Ок.')).ai)
      const post = (body: string) => worker.fetch(incoming('http://test/api/consultant', { method: 'POST', body }), env)
      expect((await post('не json')).status).toBe(400)
      expect((await post('x'.repeat(9000))).status).toBe(413)
      expect((await worker.fetch(incoming('http://test/api/consultant'), env)).status).toBe(405)
    })
  })
})

describe('checkArguments', () => {
  it('принимает пустой объект, оба параметра и null вместо «не задано»', () => {
    expect(checkArguments('{}')).toEqual({ ok: true, args: {} })
    expect(checkArguments('{"unit":"Бэк-офис","min_turnover":12.5}')).toEqual({ ok: true, args: { unit: 'Бэк-офис', min_turnover: 12.5 } })
    expect(checkArguments('{"unit":null,"min_turnover":null}')).toEqual({ ok: true, args: {} })
  })

  it('лишние поля отбрасываются, объект вместо строки допустим', () => {
    expect(checkArguments({ unit: 'ТОиР', evil: 'DROP TABLE' })).toEqual({ ok: true, args: { unit: 'ТОиР' } })
  })

  it.each([[''], ['null'], ['5'], ['[]'], ['{"min_turnover":NaN}'], [undefined], [null]])('отвергает %j', (raw) => {
    expect(checkArguments(raw).ok).toBe(false)
  })

  it('список названий в схеме функции совпадает с базой', async () => {
    const { env } = setup()
    await worker.fetch(incoming('http://test/api/summary'), env) // база наполняется при первом обращении
    const rows = await env.DB.prepare('SELECT name FROM org_units ORDER BY id').all<{ name: string }>()
    expect(rows.results.map((row) => row.name)).toEqual([...UNIT_NAMES])
    expect(FIND_UNITS_TOOL.function.parameters.properties.unit.enum).toEqual([...UNIT_NAMES])
  })
})

describe('answerProblem (защита от мусора и выдуманных чисел)', () => {
  const data = ['{"found":5,"units":[{"name":"ТОиР","headcount":"35","voluntary_turnover":"11,5 %","average_salary":"196 629 ₸","compa_ratio":"0,85"}],"company_total":{"voluntary_turnover":"13,2 %"},"demo_rules":{"turnover_above":"20,0 %","compa_ratio_below":"0,90"},"period":{"as_of":"2026-11-30"}}', 'Покажи 15 %']

  it('пропускает числа из данных и из вопроса, в любой записи пробелов и десятичного знака', () => {
    expect(answerProblem('У ТОиР текучесть 11,5 %, оклад 196 629 ₸, compa-ratio 0,85.', data)).toBeNull()
    expect(answerProblem('Оклад 196\u00a0629 ₸, текучесть 11.5 %.', data)).toBeNull()
    expect(answerProblem('Выше 15 %: ничего. Подразделений 5, данные на 30 ноября 2026.', data)).toBeNull()
    // То же число в другой записи: «20 %» и «0,9» при «20,0 %» и «0,90» в данных.
    expect(answerProblem('Порог 20 %, compa-ratio ниже 0,9.', data)).toBeNull()
    expect(answerProblem('Привет. Чем могу помочь?', data)).toBeNull()
  })

  it('отвергает число, которого нет в данных (14,2 вместо 13,2)', () => {
    expect(answerProblem('Текучесть по компании 14,2 %.', data)).toContain('14,2')
    expect(answerProblem('Оклад 196 630 ₸.', data)).toContain('196630')
    // Число не находится внутри другого: 13 не берётся из 13,2, а 5 из 35.
    expect(answerProblem('Численность 13 человек.', data)).toContain('13')
  })

  it('отвергает служебные токены и чужие письменности', () => {
    expect(answerProblem('<|channel>5767676767', data)).not.toBeNull()
    expect(answerProblem('겠습니다.\n\nТекучесть 13,2 %.', data)).not.toBeNull()
    expect(answerProblem('Текучесть 13,2 % 的', data)).not.toBeNull()
  })

  it('в запросе: выдуманное число даёт 502, а не ответ пользователю', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ai } = fakeModel(toolCallReply({}), textReply('Текучесть по компании 14,2 %.'))
    const response = await setup(ai).ask('Какая текучесть по компании?')
    warn.mockRestore()
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain('14,2')
  })

  it('в запросе: верное число проходит', async () => {
    const { ai } = fakeModel(toolCallReply({}), textReply('Текучесть по компании 13,2 %.'))
    const response = await setup(ai).ask('Какая текучесть по компании?')
    expect(response.status).toBe(200)
  })
})

describe('createRestAi (запуск в Node без workerd)', () => {
  const ACCOUNT = 'a'.repeat(32)

  it('без ключей или с неверным id аккаунта модели нет', () => {
    expect(createRestAi({})).toBeUndefined()
    expect(createRestAi({ accountId: ACCOUNT })).toBeUndefined()
    const spy = vi.spyOn(console, 'warn').mockImplementation(() => {})
    expect(createRestAi({ accountId: '../evil', apiToken: 't' })).toBeUndefined()
    spy.mockRestore()
  })

  it('ходит по REST с токеном в заголовке и снимает обёртку result', async () => {
    const fetchImpl = vi.fn(async () => Response.json({ result: textReply('Привет'), success: true, errors: [] }))
    const ai = createRestAi({ accountId: ACCOUNT, apiToken: 'secret-token' }, fetchImpl as unknown as typeof fetch)!
    const input = { messages: [], tools: [], tool_choice: 'auto' } as unknown as ChatRequest
    expect(await ai.run(MODEL, input)).toEqual(textReply('Привет'))

    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe(`https://api.cloudflare.com/client/v4/accounts/${ACCOUNT}/ai/run/${MODEL}`)
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer secret-token')
  })

  it('ошибка REST не несёт тела ответа', async () => {
    const fetchImpl = vi.fn(async () => new Response('токен secret-token не годится', { status: 429 }))
    const ai = createRestAi({ accountId: ACCOUNT, apiToken: 'secret-token' }, fetchImpl as unknown as typeof fetch)!
    await expect(ai.run(MODEL, {} as ChatRequest)).rejects.toThrow('429')
    await expect(ai.run(MODEL, {} as ChatRequest)).rejects.not.toThrow('secret-token')
  })
})
