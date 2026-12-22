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
  consult,
  GET_HR_DATA_TOOL,
  GET_TIME_TOOL,
  getTime,
  type ChatMessage,
  type ChatModel,
  type ChatRequest,
  checkPayGapArguments,
  FIND_UNITS_TOOL,
  MODEL,
  PAY_GAP_COST_TOOL,
  PAY_SCENARIO_TOOL,
  PREPARE_RAISE_TOOL,
  payGapCost,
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
    expect(first.tools).toEqual([FIND_UNITS_TOOL, PAY_GAP_COST_TOOL, GET_HR_DATA_TOOL, PAY_SCENARIO_TOOL, PREPARE_RAISE_TOOL, GET_TIME_TOOL])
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
    expect(body).toEqual({ answer: 'Здравствуйте! Спросите про подразделения.', calls: [], memory: { enabled: false, earlier: 0 } })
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
    const { ai } = fakeModel(toolCallReply({}), textReply('Текучесть по компании 14,2 %.'), textReply('Всё равно 14,2 %.'))
    const response = await setup(ai).ask('Какая текучесть по компании?')
    warn.mockRestore()
    expect(response.status).toBe(502)
    expect(await response.text()).not.toContain('14,2')
  })

  it('отвергнутый ответ: одна повторная попытка без функций, и верный ответ проходит', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ai, requests } = fakeModel(toolCallReply({}), textReply('Текучесть по компании 14,2 %.'), textReply('Текучесть по компании 13,2 %.'))
    const response = await setup(ai).ask('Какая текучесть по компании?')
    warn.mockRestore()
    expect(response.status).toBe(200)
    expect(await response.text()).toContain('13,2')
    // Третий круг: функции запрещены, модель получила причину отказа.
    expect(JSON.stringify(requests[2])).toContain('Проверка отвергла')
    expect(requests[2].tool_choice).toBe('none')
  })

  it('в запросе: верное число проходит', async () => {
    const { ai } = fakeModel(toolCallReply({}), textReply('Текучесть по компании 13,2 %.'))
    const response = await setup(ai).ask('Какая текучесть по компании?')
    expect(response.status).toBe(200)
  })
})

describe('get_time', () => {
  // Часы подменены: 16 декабря 2026, 09:31:07 по UTC = 14:31:07 в Алматы (UTC+5).
  const clock = () => new Date('2026-12-16T09:31:07Z')
  const ALMATY = '16 декабря 2026 г., 14:31:07'

  it('описание функции без параметров', () => {
    expect(GET_TIME_TOOL.function.name).toBe('get_time')
    expect(GET_TIME_TOOL.function.parameters).toEqual({ type: 'object', properties: {}, additionalProperties: false })
    expect(GET_TIME_TOOL.function.description).toContain('Вызывай всегда, когда пользователь спрашивает, который час')
    expect(GET_TIME_TOOL.function.description).toContain('Не вызывай для приветствий')
  })

  it('время: UTC, Алматы и пояс готовыми строками, секунды на месте', () => {
    expect(getTime(clock())).toEqual({ utc: '2026-12-16T09:31:07Z', almaty: ALMATY, almaty_time_zone: 'Алматы, UTC+5' })
  })

  it('переход через полночь по Алматы: дата меняется, часы 00, а не 24', () => {
    expect(getTime(new Date('2026-12-31T19:00:00Z')).almaty).toBe('1 января 2027 г., 00:00:00')
    expect(getTime(new Date('2026-12-31T18:59:59Z')).almaty).toBe('31 декабря 2026 г., 23:59:59')
  })

  it('модель просит время: код отдаёт часы сервера, ответ с этим временем проходит', async () => {
    const { ai, requests } = fakeModel(toolCallReply({}, 'get_time'), textReply('Сейчас 16 декабря 2026 г., 14:31:07 по Алматы (UTC+5).'))
    const result = await consult(ai, createNodeD1(), 'Который час?', clock)

    expect(result).toEqual({
      kind: 'ok',
      response: {
        answer: 'Сейчас 16 декабря 2026 г., 14:31:07 по Алматы (UTC+5).',
        calls: [{ name: 'get_time', arguments: '{}', ok: true, units: null, error: null }],
        memory: { enabled: false, earlier: 0 },
      },
    })
    expect(JSON.parse((toolMessages(requests[1])[0] as { content: string }).content)).toEqual({
      utc: '2026-12-16T09:31:07Z',
      almaty: ALMATY,
      almaty_time_zone: 'Алматы, UTC+5',
    })
  })

  it('выдуманное время отвергается: 14:35 нет в данных', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ai } = fakeModel(toolCallReply({}, 'get_time'), textReply('Сейчас примерно 14:35.'), textReply('Сейчас 14:35.'))
    const result = await consult(ai, createNodeD1(), 'Который час?', clock)
    warn.mockRestore()
    expect(result).toEqual({ kind: 'bad-answer' })
  })

  it('лишние поля отбрасываются и не уходят назад; нечитаемые аргументы заменяются на {} с ошибкой', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({ timezone: 'Europe/Moscow' }, 'get_time'),
      toolCallReply('{"timezone": ,,', 'get_time', 'call_2'),
      textReply('Время получить не удалось.'),
    )
    const result = await consult(ai, createNodeD1(), 'Сколько времени?', clock)
    expect(result.kind).toBe('ok')

    const echoed = (requests[2].messages.filter((m) => m.role === 'assistant') as Extract<ChatMessage, { role: 'assistant' }>[]).flatMap((m) => m.tool_calls ?? [])
    expect(echoed.map((call) => call.function.arguments)).toEqual(['{}', '{}'])
    expect(JSON.stringify(requests[2].messages)).not.toContain('Moscow')
    expect(JSON.stringify(requests[2].messages)).not.toContain(',,')
    if (result.kind === 'ok') {
      expect(result.response.calls).toEqual([
        { name: 'get_time', arguments: '{}', ok: true, units: null, error: null },
        { name: 'get_time', arguments: '{}', ok: false, units: null, error: 'Аргументы не читаются как JSON' },
      ])
    }
  })

  it('обе функции за один вопрос: сначала данные, потом время', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({}),
      toolCallReply({}, 'get_time', 'call_2'),
      textReply('Численность по компании 170, время 14:31:07.'),
    )
    const result = await consult(ai, createNodeD1(), 'Численность и время?', clock)
    expect(result.kind).toBe('ok')
    if (result.kind === 'ok') expect(result.response.calls.map((call) => [call.name, call.ok])).toEqual([['find_units', true], ['get_time', true]])
    expect(requests.at(-1)?.messages.filter((m) => m.role === 'tool')).toHaveLength(2)
  })

  it('через HTTP: функция выполняется на часах сервера, журнал с get_time', async () => {
    const { ai } = fakeModel(toolCallReply({}, 'get_time'), textReply('Время получено.'))
    const body = (await (await setup(ai).ask('Который час?')).json()) as ConsultantResponse
    expect(body).toEqual({
      answer: 'Время получено.',
      calls: [{ name: 'get_time', arguments: '{}', ok: true, units: null, error: null }],
      // Сайт не прислал идентификатор: память выключена, ничего не записано.
      memory: { enabled: false, earlier: 0 },
    })
  })
})

describe('pay_gap_cost', () => {
  it('описание и параметры', () => {
    expect(PAY_GAP_COST_TOOL.function.name).toBe('pay_gap_cost')
    expect(PAY_GAP_COST_TOOL.function.parameters).not.toHaveProperty('required')
    expect(PAY_GAP_COST_TOOL.function.parameters.properties.unit.enum).toEqual([...UNIT_NAMES])
    expect(PAY_GAP_COST_TOOL.function.description).toContain('Вызывай всегда, когда')
    expect(PAY_GAP_COST_TOOL.function.description).toContain('Не вызывай')
  })

  it('формула: оклады растут на один процент, compa умножается на k, добавка = ФОТ × (k − 1)', () => {
    // compa 0,80 → цель 0,90: k = 1,125, +12,5 %; ФОТ 1 000 000 → 125 000 в месяц.
    const cost = payGapCost(1_000_000, 0.8, 0.9)
    expect(cost?.raisePercent).toBeCloseTo(12.5, 10)
    expect(cost?.perMonth).toBeCloseTo(125_000, 6)
    // Не ниже цели (на экране «0,90»): стоимость 0, а не копейки.
    expect(payGapCost(1_000_000, 0.896, 0.9)).toEqual({ raisePercent: 0, perMonth: 0 })
    expect(payGapCost(1_000_000, 1.1, 0.9)).toEqual({ raisePercent: 0, perMonth: 0 })
    // Нет данных: нет и расчёта.
    expect(payGapCost(1_000_000, null, 0.9)).toBeNull()
  })

  it('проверка аргументов', () => {
    expect(checkPayGapArguments('{"unit":"ТОиР","target_compa_ratio":0.95}')).toEqual({ ok: true, args: { unit: 'ТОиР', target_compa_ratio: 0.95 } })
    expect(checkPayGapArguments('{"unit":null,"target_compa_ratio":null}')).toEqual({ ok: true, args: {} })
    expect(checkPayGapArguments('{')).toMatchObject({ ok: false })
    expect(checkPayGapArguments({ unit: 'Бухгалтерия' })).toMatchObject({ ok: false })
    expect(checkPayGapArguments({ target_compa_ratio: '0.9' })).toMatchObject({ ok: false })
    // 90 вместо 0,9 отвергается, а не считается.
    expect(checkPayGapArguments({ target_compa_ratio: 90 })).toMatchObject({ ok: false })
    expect(checkPayGapArguments({ target_compa_ratio: 0.4 })).toMatchObject({ ok: false })
  })

  it('без аргументов: цель = демо-правило, все подразделения; цифры сходятся с дашбордом', async () => {
    const { ai, requests } = fakeModel(toolCallReply({}, 'pay_gap_cost'), textReply('Готово.'))
    const { env, ask } = setup(ai)
    const response = await ask('Сколько стоит подтянуть оклады?')
    expect(response.status).toBe(200)

    const result = lastToolContent(requests[1])
    expect(result.target_compa_ratio).toBe(formatRatio(0.9))
    expect(result.target_is_demo_rule).toBe(true)
    expect(result.found).toBe(5)

    const summary = (await (await worker.fetch(incoming('http://test/api/summary'), env)).json()) as SummaryResponse
    let monthly = 0
    for (const row of result.units as { name: string; compa_ratio: string; cost_per_month: string }[]) {
      const source = summary.byUnit.find((unit) => unit.name === row.name)!
      expect(row.compa_ratio).toBe(formatRatio(source.compaRatio))
      const expected = payGapCost(source.fot, source.compaRatio, 0.9)
      expect(row.cost_per_month).toBe(formatMoney(Math.round(expected?.perMonth ?? 0)))
      monthly += expected?.perMonth ?? 0
    }
    expect(result.total.cost_per_month).toBe(formatMoney(Math.round(monthly)))
    expect(result.total.cost_per_year).toBe(formatMoney(Math.round(monthly * 12)))

    const body = (await response.json()) as ConsultantResponse
    expect(body.calls).toEqual([{ name: 'pay_gap_cost', arguments: '{}', ok: true, units: 5, error: null }])
  })

  it('одно подразделение и своя цель', async () => {
    const { ai, requests } = fakeModel(toolCallReply({ unit: 'ТОиР', target_compa_ratio: 1 }, 'pay_gap_cost'), textReply('Готово.'))
    const { ask } = setup(ai)
    const response = await ask('Сколько стоит довести ТОиР до середины вилки?')
    const result = lastToolContent(requests[1])
    expect(result.found).toBe(1)
    expect(result.units[0].name).toBe('ТОиР')
    expect(result.target_compa_ratio).toBe(formatRatio(1))
    expect(result.target_is_demo_rule).toBe(false)
    const body = (await response.json()) as ConsultantResponse
    expect(body.calls[0]).toMatchObject({ name: 'pay_gap_cost', arguments: '{"unit":"ТОиР","target_compa_ratio":1}', ok: true, units: 1 })
  })

  it('плохие аргументы: функция не выполняется, модель получает ошибку, журнал помечает её', async () => {
    const { ai, requests } = fakeModel(toolCallReply({ target_compa_ratio: 90 }, 'pay_gap_cost'), textReply('Не получилось.'))
    const { ask } = setup(ai)
    const body = (await (await ask('Сколько стоит поднять до 90?')).json()) as ConsultantResponse
    expect(body.calls).toEqual([
      { name: 'pay_gap_cost', arguments: '{}', ok: false, units: null, error: expect.stringContaining('target_compa_ratio') },
    ])
    expect(lastToolContent(requests[1])).toHaveProperty('error')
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
