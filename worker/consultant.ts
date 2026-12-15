// ИИ-консультант: модель сама решает, вызвать ли функцию find_units. Цифры отдаёт код
// (getSummary, те же, что на дашборде), модель их только пересказывает.
// Формат запроса и ответа: https://developers.cloudflare.com/workers-ai/models/gemma-4-26b-a4b-it/
// (tools: {type:'function', function:{...}}; ответ: choices[0].message.tool_calls[].function.arguments — JSON-строка;
// результат функции: {role:'tool', tool_call_id, content}).
import type { ConsultantCall, ConsultantResponse, UnitMetrics } from '../shared/api.ts'
import { COMPA_WARNING_RATIO, compaSeverity, TURNOVER_ALERT_PERCENT, turnoverSeverity } from '../shared/rules.ts'
import { CONSULTANT_MAX_QUESTION, UNIT_NAMES } from '../shared/types.ts'
// Форматирование то же, что на дашборде: запятая в дробях, «11,5 %», «196 629 ₸».
import { formatMoney, formatNumber, formatPercent, formatRatio } from '../src/format.ts'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import { fail, json } from './http.ts'
import { ensureSeeded } from './seed/index.ts'
import { getSummary } from './summary.ts'

export const MODEL = '@cf/google/gemma-4-26b-a4b-it'

const MAX_BODY_LENGTH = 8000
/** Сколько раз за один вопрос можно обратиться к модели; последний раз — уже без функций. */
const MAX_STEPS = 4
/** Сколько вызовов функции берём из одного ответа модели. */
const MAX_CALLS_PER_STEP = 3
// Модель рассуждает перед ответом, и рассуждение входит в этот лимит: при малом лимите ответа не остаётся.
const MAX_ANSWER_TOKENS = 4000

export const UNAVAILABLE = 'Консультант временно недоступен'

// --- Узкий интерфейс модели: ровно то, что используем у Workers AI. Настоящий binding AI подходит
// под него, в тестах вместо него скрипт с заготовленными ответами.
export interface ChatToolCall {
  id: string
  type: 'function'
  function: { name: string; arguments: string }
}

export type ChatMessage =
  | { role: 'system' | 'user'; content: string }
  | { role: 'assistant'; content: string | null; tool_calls?: ChatToolCall[] }
  | { role: 'tool'; tool_call_id: string; content: string }

export interface ChatRequest {
  messages: ChatMessage[]
  tools: (typeof FIND_UNITS_TOOL)[]
  tool_choice: 'auto' | 'none'
  temperature: number
  max_completion_tokens: number
  parallel_tool_calls: boolean
}

export interface ChatModel {
  run(model: string, input: ChatRequest): Promise<unknown>
}

// --- Функция для модели.
export const FIND_UNITS_TOOL = {
  type: 'function',
  function: {
    name: 'find_units',
    description:
      'Возвращает показатели подразделений SAMGAU: численность, текучесть, средний оклад, compa-ratio. ' +
      'Вызывай всегда, когда пользователь спрашивает о цифрах, подразделениях, текучести, окладах или о проблемных местах. ' +
      'Не вызывай для приветствий. Оба фильтра необязательны: без них вернёт все подразделения',
    parameters: {
      type: 'object',
      properties: {
        unit: { type: 'string', enum: [...UNIT_NAMES], description: 'Название подразделения' },
        min_turnover: {
          type: 'number',
          description: 'Минимальная добровольная текучесть за 12 месяцев, в процентах (например, 15)',
        },
      },
      additionalProperties: false,
    },
  },
} as const

const SYSTEM_PROMPT = [
  'Ты консультант по HR-данным вымышленной авиакомпании SAMGAU. Отвечай по-русски, коротко, обычным текстом без Markdown.',
  'Все цифры бери только из результата функции find_units. Сам ничего не считай, не пересчитывай, не округляй иначе и не придумывай.',
  'Значения в результате уже записаны по-русски (запятая в дробях, «11,5 %», «196 629 ₸», «0,85»). Переписывай их дословно, ничего не меняя в записи; «—» значит, что данных нет.',
  'Если функция вернула пустой список или ошибку, так и скажи: ничего не нашлось. Не подставляй другие цифры.',
  'У каждой строки есть флаги turnover_above_demo_rule и compa_below_demo_rule: true значит, что значение нарушает демо-правило, false не нарушает, null данных нет. Проблемными местами называй только строки с true.',
  'Итог по всей компании лежит в company_total и не зависит от фильтров. Для вопросов про компанию в целом бери его; не складывай и не усредняй подразделения сам.',
  `Пороги называй демо-правилами, а не нормами отрасли: текучесть выше ${formatPercent(TURNOVER_ALERT_PERCENT)} и compa-ratio ниже ${formatRatio(COMPA_WARNING_RATIO)} это учебные значения.`,
  'На приветствия отвечай коротко и без функции. Если вопрос не про HR-данные подразделений, скажи, что отвечаешь только на них.',
].join('\n')

// --- Проверка аргументов, которые пришли от модели. Им нельзя верить.
export interface FindUnitsArgs {
  unit?: string
  min_turnover?: number
}

type Checked = { ok: true; args: FindUnitsArgs } | { ok: false; error: string }

const isUnitName = (value: unknown): value is (typeof UNIT_NAMES)[number] =>
  typeof value === 'string' && (UNIT_NAMES as readonly string[]).includes(value)

/** Аргументы приходят JSON-строкой (так в схеме модели); объект тоже принимаем. Остальное не читается. */
export function checkArguments(raw: unknown): Checked {
  let value: unknown = raw
  if (typeof raw === 'string') {
    try {
      value = JSON.parse(raw)
    } catch {
      return { ok: false, error: 'Аргументы не читаются как JSON' }
    }
  }
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return { ok: false, error: 'Аргументы должны быть JSON-объектом' }
  }

  const { unit, min_turnover } = value as Record<string, unknown>
  const args: FindUnitsArgs = {}
  // null от модели значит «не задано»: так она часто пропускает необязательные поля.
  if (unit !== undefined && unit !== null) {
    if (!isUnitName(unit)) return { ok: false, error: `unit должен быть одним из: ${UNIT_NAMES.join(', ')}` }
    args.unit = unit
  }
  if (min_turnover !== undefined && min_turnover !== null) {
    if (typeof min_turnover !== 'number' || !Number.isFinite(min_turnover)) {
      return { ok: false, error: 'min_turnover должен быть числом (проценты)' }
    }
    args.min_turnover = min_turnover
  }
  return { ok: true, args }
}

// --- Сама функция: фильтрует то, что вернул getSummary. Новых формул нет.
// Округление такое же, как на экране (формат в src/format.ts): 1 знак у процентов, 2 у compa-ratio.
const round = (value: number | null, digits: number) =>
  value === null ? null : Math.round(value * 10 ** digits) / 10 ** digits

/** Показатели одной строки для модели: числа готовой строкой на русском (как на дашборде) и флаги демо-правил. */
function showMetrics(metrics: UnitMetrics) {
  return {
    headcount: formatNumber(metrics.headcount),
    voluntary_turnover: formatPercent(metrics.voluntaryTurnover),
    average_salary: formatMoney(round(metrics.averageSalary, 0)),
    compa_ratio: formatRatio(metrics.compaRatio),
    // true: значение нарушает демо-правило; false: не нарушает; null: данных нет.
    turnover_above_demo_rule: metrics.voluntaryTurnover === null ? null : turnoverSeverity(metrics.voluntaryTurnover) === 'danger',
    compa_below_demo_rule: metrics.compaRatio === null ? null : compaSeverity(metrics.compaRatio) === 'warning',
  }
}

export async function findUnits(db: Db, { unit, min_turnover }: FindUnitsArgs) {
  await ensureSeeded(db)
  const summary = await getSummary(db, null)
  if (summary === null || summary === 'unknown-unit') return null

  const units = summary.byUnit
    .map((row) => ({ ...row, turnover: round(row.voluntaryTurnover, 1) }))
    .filter((row) => unit === undefined || row.name === unit)
    .filter((row) => min_turnover === undefined || (row.turnover !== null && row.turnover >= min_turnover))

  return {
    period: { from: summary.period.from, to: summary.period.to, as_of: summary.period.asOf },
    found: units.length,
    units: units.map((row) => ({ name: row.name, ...showMetrics(row) })),
    // Итог по всей компании. Не зависит от фильтров: модель не должна складывать и усреднять подразделения сама.
    company_total: showMetrics(summary.total),
    demo_rules: {
      note: 'Учебные пороги, не нормы отрасли',
      turnover_above: formatPercent(TURNOVER_ALERT_PERCENT),
      compa_ratio_below: formatRatio(COMPA_WARNING_RATIO),
    },
  }
}

// --- Разбор ответа модели.
interface RawToolCall {
  id: string
  name: unknown
  arguments: unknown
}

interface ModelMessage {
  content: string | null
  toolCalls: RawToolCall[]
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

function readMessage(response: unknown): ModelMessage | null {
  if (!isRecord(response) || !Array.isArray(response.choices)) return null
  const first: unknown = response.choices[0]
  const message = isRecord(first) ? first.message : null
  if (!isRecord(message)) return null

  const toolCalls = (Array.isArray(message.tool_calls) ? message.tool_calls : []).flatMap(
    (call: unknown, index): RawToolCall[] => {
      if (!isRecord(call) || !isRecord(call.function)) return []
      return [
        {
          id: typeof call.id === 'string' && call.id ? call.id : `call_${index}`,
          name: call.function.name,
          arguments: call.function.arguments,
        },
      ]
    },
  )
  return { content: typeof message.content === 'string' ? message.content : null, toolCalls }
}

// --- Проверка ответа модели. Промпту верить нельзя: в проверке нашлись и мусор («<|channel>5767…»,
// корейские слова), и выдуманное число (14,2 % вместо 13,2 %). Такой ответ пользователю не показываем.
const FOREIGN_SCRIPT = /[\p{Script=Hangul}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Thai}]/u
const NUMBER = /\d+(?:[.,]\d+)?/g

// «196 629» (с обычным или неразрывным пробелом) → «196629»; «13.2» → «13,2»: сравниваем сами числа, не запись.
const normalize = (text: string) => text.replace(/(?<=\d)[\s\u00a0\u202f](?=\d{3}(?!\d))/g, '').replace(/(?<=\d)\.(?=\d)/g, ',')

const numbersIn = (text: string) =>
  (normalize(text).match(NUMBER) ?? []).map((written) => ({ written, value: Number(written.replace(',', '.')) }))

/** Почему ответ нельзя показывать; null, если с ним всё в порядке. */
export function answerProblem(answer: string, sources: string[]): string | null {
  if (/<\|/.test(answer) || FOREIGN_SCRIPT.test(answer)) return 'служебные токены или чужие письменности'
  // Сравниваем значения, а не запись: «20 %» в ответе подходит к «20,0 %» в данных, но 13 не берётся из 13,2.
  const known = new Set(numbersIn(sources.join('\n')).map(({ value }) => value))
  const unknown = numbersIn(answer).find(({ value }) => !known.has(value))
  return unknown ? `число ${unknown.written} нет ни в данных, ни в вопросе` : null
}

// --- Один вопрос: цикл «модель → функция → модель».
export type ConsultResult =
  | { kind: 'ok'; response: ConsultantResponse }
  | { kind: 'unavailable' }
  | { kind: 'bad-answer' }

const toolContent = (value: unknown) => JSON.stringify(value)

export async function consult(ai: ChatModel, db: Db, question: string): Promise<ConsultResult> {
  const messages: ChatMessage[] = [
    { role: 'system', content: SYSTEM_PROMPT },
    { role: 'user', content: question },
  ]
  const calls: ConsultantCall[] = []

  for (let step = 0; step < MAX_STEPS; step += 1) {
    const last = step === MAX_STEPS - 1
    let raw: unknown
    try {
      raw = await ai.run(MODEL, {
        messages,
        tools: [FIND_UNITS_TOOL],
        // На последнем круге функции запрещены: модель обязана ответить текстом.
        tool_choice: last ? 'none' : 'auto',
        temperature: 0.2,
        max_completion_tokens: MAX_ANSWER_TOKENS,
        parallel_tool_calls: false,
      })
    } catch (error) {
      // В том числе исчерпанный бесплатный лимит. Подробности только в журнал, не наружу.
      console.error(error)
      return { kind: 'unavailable' }
    }

    const message = readMessage(raw)
    if (!message) {
      console.warn('Ответ модели не разобран')
      return { kind: 'bad-answer' }
    }

    const requested = message.toolCalls.slice(0, MAX_CALLS_PER_STEP)
    if (requested.length === 0 || last) {
      const answer = message.content?.trim()
      if (!answer) {
        // Например, finish_reason «length»: рассуждение съело все токены и на ответ не осталось.
        const choice = isRecord(raw) && Array.isArray(raw.choices) && isRecord(raw.choices[0]) ? raw.choices[0] : null
        console.warn(`Пустой ответ модели, finish_reason: ${String(choice?.finish_reason)}`)
        return { kind: 'bad-answer' }
      }
      // Допустимые числа: те, что вернула функция, и те, что назвал сам пользователь.
      const problem = answerProblem(answer, [question, ...messages.flatMap((m) => (m.role === 'tool' ? [m.content] : []))])
      if (problem) {
        // Сам ответ в журнал сервера (данные синтетические): без него не разобрать, ошибка это модели или защиты.
        console.warn(`Ответ модели отвергнут: ${problem}`, JSON.stringify(answer))
        return { kind: 'bad-answer' }
      }
      return { kind: 'ok', response: { answer, calls } }
    }

    // Сначала проверяем и выполняем, потом возвращаем модели ровно то, что выполнено:
    // нечитаемые аргументы заменяются на {} и не уходят назад.
    const echoed: ChatToolCall[] = []
    const results: ChatMessage[] = []
    for (const call of requested) {
      const name = typeof call.name === 'string' ? call.name : ''
      const checked = name === FIND_UNITS_TOOL.function.name ? checkArguments(call.arguments) : null
      const sent = checked?.ok ? JSON.stringify(checked.args) : '{}'
      echoed.push({ id: call.id, type: 'function', function: { name, arguments: sent } })

      let entry: ConsultantCall
      let content: string
      if (checked === null) {
        const error = 'Такой функции нет. Доступна только find_units'
        entry = { name: name.slice(0, 60), arguments: sent, ok: false, units: null, error }
        content = toolContent({ error })
      } else if (!checked.ok) {
        entry = { name, arguments: sent, ok: false, units: null, error: checked.error }
        content = toolContent({ error: checked.error })
      } else {
        const found = await findUnits(db, checked.args)
        if (found === null) {
          const error = 'Данных пока нет'
          entry = { name, arguments: sent, ok: false, units: null, error }
          content = toolContent({ error })
        } else {
          entry = { name, arguments: sent, ok: true, units: found.found, error: null }
          content = toolContent(found)
        }
      }
      calls.push(entry)
      results.push({ role: 'tool', tool_call_id: call.id, content })
    }

    messages.push({ role: 'assistant', content: message.content, tool_calls: echoed }, ...results)
  }

  return { kind: 'bad-answer' } // недостижимо: последний круг всегда возвращает результат
}

// --- HTTP: POST /api/consultant {question}.
export async function handleConsultant(request: Request, env: Env) {
  if (request.method !== 'POST') return fail(405, 'Метод не поддерживается')

  const text = await request.text()
  if (text.length > MAX_BODY_LENGTH) return fail(413, 'Слишком большой запрос')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, 'Некорректный JSON')
  }
  const question = isRecord(body) && typeof body.question === 'string' ? body.question.trim() : ''
  if (!question) return fail(400, 'Введите вопрос')
  // Считаем символы, а не байты и не UTF-16: эмодзи это один символ.
  if (Array.from(question).length > CONSULTANT_MAX_QUESTION) {
    return fail(400, `Вопрос длиннее ${CONSULTANT_MAX_QUESTION} символов`)
  }

  if (!env.AI) return fail(503, UNAVAILABLE)
  const result = await consult(env.AI, env.DB, question)
  if (result.kind === 'unavailable') return fail(503, UNAVAILABLE)
  if (result.kind === 'bad-answer') return fail(502, 'Консультант не смог ответить. Попробуйте переформулировать вопрос')
  return json(result.response)
}
