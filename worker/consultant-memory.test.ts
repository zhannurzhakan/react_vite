import { describe, expect, it, vi } from 'vitest'
import { createNodeD1 } from '../dev/node-d1.ts'
import type { ConsultantHistoryResponse, ConsultantResponse } from '../shared/api.ts'
import {
  checkSearchArguments,
  formatWhen,
  MODEL,
  SEARCH_HISTORY_TOOL,
  type ChatMessage,
  type ChatModel,
  type ChatRequest,
} from './consultant.ts'
import {
  DIGEST_EXCHANGES,
  HISTORY_PAGE,
  isClientId,
  loadContext,
  RECENT_EXCHANGES,
  saveExchange,
  searchHistory,
  searchWords,
} from './consultant-memory.ts'
import worker, { type Env } from './index.ts'

// Модель подменена скриптом, как в consultant.test.ts: реальных вызовов нет.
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

const textReply = (content: string) => ({ choices: [{ message: { role: 'assistant', content }, finish_reason: 'stop' }] })
const toolCallReply = (args: unknown, name: string) => ({
  choices: [
    {
      message: {
        role: 'assistant',
        content: null,
        tool_calls: [{ id: 'call_1', type: 'function', function: { name, arguments: JSON.stringify(args) } }],
      },
      finish_reason: 'tool_calls',
    },
  ],
})

const ALICE = '3f1c6a52-8b7e-4d1a-9c2f-0a1b2c3d4e5f'
const BOB = '9a8b7c6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d'

const incoming = (url: string, init?: RequestInit) => new Request(url, init) as unknown as Parameters<typeof worker.fetch>[0]

function setup(ai?: ChatModel) {
  const db = createNodeD1()
  const env = { DB: db, AI: ai } as unknown as Env
  const ask = (question: string, clientId: string | null = ALICE) =>
    worker.fetch(
      incoming('http://test/api/consultant', {
        method: 'POST',
        headers: clientId === null ? {} : { 'X-Client-Id': clientId },
        body: JSON.stringify({ question }),
      }),
      env,
    )
  const history = (clientId: string | null = ALICE, method = 'GET') =>
    worker.fetch(incoming('http://test/api/consultant/history', { method, headers: clientId === null ? {} : { 'X-Client-Id': clientId } }), env)
  return { db, env, ask, history }
}

const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString()
const saved = (db: ReturnType<typeof createNodeD1>, clientId: string, createdAt: string, question: string, answer: string) =>
  saveExchange(db, clientId, { createdAt, question, answer, calls: [] })

const systemText = (request: ChatRequest) => (request.messages[0] as { content: string }).content

describe('память консультанта: запись', () => {
  it('ответ на вопрос запоминается и виден в истории', async () => {
    const { ai } = fakeModel(textReply('Здравствуйте!'))
    const { ask, history } = setup(ai)
    const body = (await (await ask('Привет')).json()) as ConsultantResponse
    expect(body.memory).toEqual({ enabled: true, earlier: 0 })

    const list = (await (await history()).json()) as ConsultantHistoryResponse
    expect(list.total).toBe(1)
    expect(list.messages).toMatchObject([{ question: 'Привет', answer: 'Здравствуйте!', calls: [] }])
    expect(new Date(list.messages[0].createdAt).getTime()).toBeGreaterThan(Date.now() - 60_000)
  })

  it('без идентификатора память выключена: ничего не пишется, ответ как раньше', async () => {
    const { ai, requests } = fakeModel(textReply('Здравствуйте!'))
    const { ask, db } = setup(ai)
    const body = (await (await ask('Привет', null)).json()) as ConsultantResponse
    expect(body.memory).toEqual({ enabled: false, earlier: 0 })
    expect(requests[0].tools.map((tool) => tool.function.name)).not.toContain('search_history')
    expect((await db.prepare('SELECT count(*) AS n FROM consultant_messages').first<{ n: number }>())?.n).toBe(0)
  })

  it('журнал вызовов сохраняется вместе с ответом', async () => {
    const { ai } = fakeModel(toolCallReply({ unit: 'ТОиР' }, 'find_units'), textReply('ТОиР: готово.'))
    const { ask, history } = setup(ai)
    await ask('Покажи ТОиР')
    const list = (await (await history()).json()) as ConsultantHistoryResponse
    expect(list.messages[0].calls).toEqual([{ name: 'find_units', arguments: '{"unit":"ТОиР"}', ok: true, units: 1, error: null }])
  })

  it('вопрос без ответа не запоминается', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ai } = fakeModel(textReply('Корейское слово 안녕'), textReply('Снова слово 안녕'))
    const { ask, history } = setup(ai)
    expect((await ask('Привет')).status).toBe(502)
    warn.mockRestore()
    expect(((await (await history()).json()) as ConsultantHistoryResponse).total).toBe(0)
  })

  it('чужой идентификатор не видит чужие вопросы', async () => {
    const { ai, requests } = fakeModel(textReply('Первый.'), textReply('Второй.'))
    const { ask, history } = setup(ai)
    await ask('Секретный вопрос про ТОиР', ALICE)
    await ask('Привет', BOB)

    expect(JSON.stringify(requests[1].messages)).not.toContain('Секретный')
    expect(((await (await history(BOB)).json()) as ConsultantHistoryResponse).messages.map((m) => m.question)).toEqual(['Привет'])
  })

  it('некорректный идентификатор отвергается до обращения к модели', async () => {
    const { ai, requests } = fakeModel(textReply('не должно вызываться'))
    const { ask, history } = setup(ai)
    expect((await ask('Привет', 'not-a-uuid')).status).toBe(400)
    expect((await ask('Привет', "x'; DROP TABLE consultant_messages;--")).status).toBe(400)
    expect(requests).toHaveLength(0)
    expect((await history('not-a-uuid')).status).toBe(400)
    expect((await history(null)).status).toBe(400)
    expect((await history(ALICE, 'POST')).status).toBe(405)
    expect(isClientId(ALICE)).toBe(true)
  })

  it('нет таблицы памяти (миграция не применена): консультант отвечает, но говорит, что не запомнил', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { ai } = fakeModel(textReply('Здравствуйте!'))
    const { ask, db, history } = setup(ai)
    await db.prepare('DROP TABLE consultant_messages').run()

    const response = await ask('Привет')
    expect(response.status).toBe(200)
    expect(((await response.json()) as ConsultantResponse).memory.enabled).toBe(false)
    expect((await history()).status).toBe(503)
    error.mockRestore()
  })
})

describe('память консультанта: что видит модель', () => {
  it('вчерашние вопрос и ответ идут в диалоге с датой; в системном сообщении правила памяти и сегодняшняя дата', async () => {
    const { ai, requests } = fakeModel(textReply('Вчера вы спрашивали про ТОиР: текучесть там выше.'))
    const { ask, db } = setup(ai)
    const yesterday = daysAgo(1)
    await saved(db, ALICE, yesterday, 'Покажи ТОиР', 'ТОиР: численность 31, текучесть 12,5 %.')

    const body = (await (await ask('А как у них с окладами?')).json()) as ConsultantResponse
    expect(body.memory).toEqual({ enabled: true, earlier: 1 })

    const { messages, tools } = requests[0]
    expect(messages.map((message) => message.role)).toEqual(['system', 'user', 'assistant', 'user'])
    expect(messages[1]).toEqual({ role: 'user', content: `(${formatWhen(yesterday)}) Покажи ТОиР` })
    expect(messages[2]).toEqual({ role: 'assistant', content: 'ТОиР: численность 31, текучесть 12,5 %.' })
    expect(messages[3]).toEqual({ role: 'user', content: 'А как у них с окладами?' })
    expect(systemText(requests[0])).toContain('ПАМЯТЬ')
    expect(systemText(requests[0])).toContain('Сегодня')
    expect(tools.map((tool) => tool.function.name)).toEqual(['find_units', 'pay_gap_cost', 'get_hr_data', 'pay_scenario', 'prepare_raise', 'get_time', 'search_history'])
  })

  it('прежние цифры можно называть, а новые выдуманные отвергаются', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const { ai } = fakeModel(
      textReply('Вчера мы считали 411 196 ₸ в месяц.'),
      textReply('Вчера мы считали 500 000 ₸ в месяц.'),
      textReply('Вчера мы считали 500 000 ₸ в месяц.'),
    )
    const { ask, db } = setup(ai)
    await saved(db, ALICE, daysAgo(1), 'Сколько стоит подтянуть ТОиР до 0,9?', 'Оценка: 411 196 ₸ в месяц.')

    expect((await ask('Напомни расчёт')).status).toBe(200)
    expect((await ask('Напомни расчёт ещё раз')).status).toBe(502)
    warn.mockRestore()
  })

  it('окно: 10 последних целиком, 40 более ранних сводкой, остальные только через поиск', async () => {
    const { db } = setup()
    for (let index = 1; index <= 55; index += 1) {
      await saved(db, ALICE, daysAgo(60 - index), `Вопрос номер ${index}`, `Ответ номер ${index}`)
    }
    const context = await loadContext(db, ALICE)
    expect(context.total).toBe(55)
    expect(context.recent.map((item) => item.question)).toEqual(
      Array.from({ length: RECENT_EXCHANGES }, (_, i) => `Вопрос номер ${55 - RECENT_EXCHANGES + 1 + i}`),
    )
    expect(context.older).toHaveLength(DIGEST_EXCHANGES)
    expect(context.older[0].question).toBe('Вопрос номер 6')
    expect(context.older.at(-1)?.question).toBe('Вопрос номер 45')
    expect(context.hidden).toBe(5)
  })

  it('самые ранние вопросы за окном консультант находит через search_history', async () => {
    const { ai, requests } = fakeModel(
      toolCallReply({ query: 'текучесть' }, 'search_history'),
      textReply('Да, давно вы спрашивали про текучесть в Наземной службе: 24,0 %.'),
    )
    const { ask, db } = setup(ai)
    await saved(db, ALICE, daysAgo(90), 'Какая текучесть в Наземной службе?', 'В Наземной службе текучесть 24,0 %.')
    for (let index = 1; index <= 55; index += 1) {
      await saved(db, ALICE, daysAgo(60 - index), `Пустой вопрос ${index}`, `Ответ ${index}`)
    }

    const response = await ask('Мы раньше обсуждали текучесть?')
    const body = (await response.json()) as ConsultantResponse
    expect(response.status).toBe(200)
    expect(systemText(requests[0])).toContain('здесь не показаны')
    expect(systemText(requests[0])).not.toContain('Наземной службе')

    const toolMessage = requests[1].messages.find((message): message is Extract<ChatMessage, { role: 'tool' }> => message.role === 'tool')!
    const found = JSON.parse(toolMessage.content)
    expect(found.found).toBe(1)
    expect(found.matches[0]).toMatchObject({ question: 'Какая текучесть в Наземной службе?' })
    expect(body.calls).toEqual([{ name: 'search_history', arguments: '{"query":"текучесть"}', ok: true, units: 1, error: null }])
  })

  it('без истории поиск не предлагается и не выполняется', async () => {
    const { ai, requests } = fakeModel(toolCallReply({ query: 'текуч' }, 'search_history'), textReply('Не нашёл.'))
    const { ask } = setup(ai)
    const body = (await (await ask('Что мы обсуждали?')).json()) as ConsultantResponse
    expect(requests[0].tools.map((tool) => tool.function.name)).not.toContain('search_history')
    expect(body.calls[0]).toMatchObject({ name: 'search_history', ok: false })
  })
})

describe('поиск по истории', () => {
  it('слова: корни, без повторов, без знаков, не больше пяти', () => {
    expect(searchWords('Текучесть, текучести!')).toEqual(['текучес'])
    expect(searchWords('ТОиР 90 а')).toEqual(['тоир', '90'])
    expect(searchWords("100% _ \\ '")).toEqual(['100'])
    expect(searchWords('один два три четыре пять шесть семь')).toHaveLength(5)
    expect(searchWords('   ')).toEqual([])
  })

  it('ищет без учёта регистра и окончаний, только у своего пользователя, свежие первыми', async () => {
    const { db } = setup()
    await saved(db, ALICE, daysAgo(3), 'Какая ТЕКУЧЕСТЬ в ТОиР?', 'ТОиР: 12,5 %.')
    await saved(db, ALICE, daysAgo(2), 'Покажи Бэк-офис', 'Бэк-офис: оклады низкие.')
    await saved(db, ALICE, daysAgo(1), 'У кого высокая текучести?', 'В Наземной службе.')
    await saved(db, BOB, daysAgo(1), 'Моя текучесть', 'Чужое.')

    expect((await searchHistory(db, ALICE, 'текучесть')).map((item) => item.question)).toEqual([
      'У кого высокая текучести?',
      'Какая ТЕКУЧЕСТЬ в ТОиР?',
    ])
    // Все слова сразу: И, а не ИЛИ.
    expect((await searchHistory(db, ALICE, 'текучесть тоир')).map((item) => item.question)).toEqual(['Какая ТЕКУЧЕСТЬ в ТОиР?'])
    expect(await searchHistory(db, ALICE, 'зарплата')).toEqual([])
    expect(await searchHistory(db, ALICE, '   ')).toEqual([])
  })

  it('% и _ в запросе не работают как шаблон', async () => {
    const { db } = setup()
    await saved(db, ALICE, daysAgo(1), 'Привет', 'Здравствуйте')
    expect(await searchHistory(db, ALICE, '%')).toEqual([])
    expect(await searchHistory(db, ALICE, '_ _')).toEqual([])
  })

  it('проверка аргументов search_history', () => {
    expect(checkSearchArguments('{"query":"  текуч  "}')).toEqual({ ok: true, args: { query: 'текуч' } })
    expect(checkSearchArguments({ query: 'текуч', evil: 'DROP TABLE' })).toEqual({ ok: true, args: { query: 'текуч' } })
    expect(checkSearchArguments('{')).toMatchObject({ ok: false })
    expect(checkSearchArguments({})).toMatchObject({ ok: false })
    expect(checkSearchArguments({ query: '   ' })).toMatchObject({ ok: false })
    expect(checkSearchArguments({ query: 5 })).toMatchObject({ ok: false })
    expect(checkSearchArguments({ query: 'а'.repeat(101) })).toMatchObject({ ok: false })
    expect(SEARCH_HISTORY_TOOL.function.parameters.required).toEqual(['query'])
  })
})

describe('GET /api/consultant/history', () => {
  it('отдаёт последние 50 от старых к новым и общее число', async () => {
    const { db, history } = setup()
    for (let index = 1; index <= HISTORY_PAGE + 5; index += 1) {
      await saved(db, ALICE, daysAgo(100 - index), `Вопрос ${index}`, `Ответ ${index}`)
    }
    const list = (await (await history()).json()) as ConsultantHistoryResponse
    expect(list.total).toBe(55)
    expect(list.messages).toHaveLength(HISTORY_PAGE)
    expect(list.messages[0].question).toBe('Вопрос 6')
    expect(list.messages.at(-1)?.question).toBe('Вопрос 55')
  })

  it('пустая история', async () => {
    const list = (await (await setup().history()).json()) as ConsultantHistoryResponse
    expect(list).toEqual({ total: 0, messages: [] })
  })
})
