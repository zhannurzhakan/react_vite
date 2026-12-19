// ИИ-консультант: модель сама решает, вызвать ли функцию (find_units, pay_gap_cost или get_time). Цифры отдаёт код
// (getSummary, те же, что на дашборде; стоимость выравнивания считается из них; время берётся с часов сервера),
// модель их только пересказывает.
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

export interface ToolDefinition {
  type: 'function'
  function: { name: string; description: string; parameters: object }
}

export interface ChatRequest {
  messages: ChatMessage[]
  tools: ToolDefinition[]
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

export const PAY_GAP_COST_TOOL = {
  type: 'function',
  function: {
    name: 'pay_gap_cost',
    // Описание написано автором проекта, своими словами.
    description:
      'Считает, сколько стоит поднять оклады подразделения, чтобы средний compa-ratio достиг целевого значения. ' +
      'Вызывай всегда, когда пользователь спрашивает, сколько стоит выровнять, подтянуть или поднять оклад тем или иным подразделениям. ' +
      'Не вызывай для вопросов о текущих цифрах без расчёта стоимости и для приветствий',
    parameters: {
      type: 'object',
      properties: {
        unit: { type: 'string', enum: [...UNIT_NAMES], description: 'Название подразделения' },
        target_compa_ratio: {
          type: 'number',
          description: 'Целевой compa-ratio, от 0,5 до 1,5 (например, 0,9). Это не проценты',
        },
      },
      additionalProperties: false,
    },
  },
} as const

export const GET_TIME_TOOL = {
  type: 'function',
  function: {
    name: 'get_time',
    description:
      'Возвращает точное текущее время с секундами: UTC и местное время Алматы, а также дату. ' +
      'Вызывай всегда, когда пользователь спрашивает, который час, сколько времени, какая сегодня дата или какой сейчас день. ' +
      'Не вызывай для приветствий и вопросов о подразделениях. Параметров нет',
    parameters: { type: 'object', properties: {}, additionalProperties: false },
  },
} as const

const TOOLS: ToolDefinition[] = [FIND_UNITS_TOOL, PAY_GAP_COST_TOOL, GET_TIME_TOOL]

const SYSTEM_PROMPT = [
  'Ты консультант по HR-данным вымышленной авиакомпании SAMGAU. Отвечай по-русски, коротко, обычным текстом без Markdown.',
  'Все цифры бери только из результатов функций find_units, pay_gap_cost и get_time. Сам ничего не считай, не пересчитывай, не округляй иначе и не придумывай.',
  'Значения в результате уже записаны по-русски (запятая в дробях, «11,5 %», «196 629 ₸», «0,85»). Переписывай их дословно, ничего не меняя в записи; «—» значит, что данных нет.',
  'Если функция вернула пустой список или ошибку, так и скажи: ничего не нашлось. Не подставляй другие цифры.',
  'У каждой строки есть флаги turnover_above_demo_rule и compa_below_demo_rule: true значит, что значение нарушает демо-правило, false не нарушает, null данных нет. Проблемными местами называй только строки с true.',
  'Итог по всей компании лежит в company_total и не зависит от фильтров. Для вопросов про компанию в целом бери его; не складывай и не усредняй подразделения сам.',
  `Пороги называй демо-правилами, а не нормами отрасли: текучесть выше ${formatPercent(TURNOVER_ALERT_PERCENT)} и compa-ratio ниже ${formatRatio(COMPA_WARNING_RATIO)} это учебные значения.`,
  'Стоимость выравнивания окладов бери только из pay_gap_cost и называй оценкой: оклады условно растут на один процент у всех работающих подразделения. Если подразделение уже не ниже цели, стоимость нулевая. Стоимость по нескольким подразделениям не складывай, бери total.',
  'Дату и время бери только из результата функции get_time и называй с указанием пояса (UTC или Алматы). Сам время не угадывай, часовые пояса не пересчитывай и интервалы не считай.',
  'Всегда называй в ответе порог или цель, по которым считал: например, «ниже демо-правила 0,90» или «до целевого compa-ratio 0,90». Если пользователь не назвал порог или цель и ты взял значение по умолчанию, скажи об этом. Если пользователь назвал число, которое не похоже на compa-ratio (например, 90 вместо 0,9), не угадывай молча: скажи, как ты его понял, или попроси уточнить.',
  'На приветствия отвечай коротко и без функции. Если вопрос не про HR-данные подразделений, не про стоимость выравнивания окладов и не про текущее время, скажи, что отвечаешь только на них.',
].join('\n')

// --- Проверка аргументов, которые пришли от модели. Им нельзя верить.
export interface FindUnitsArgs {
  unit?: string
  min_turnover?: number
}

type Checked = { ok: true; args: FindUnitsArgs } | { ok: false; error: string }

const isUnitName = (value: unknown): value is (typeof UNIT_NAMES)[number] =>
  typeof value === 'string' && (UNIT_NAMES as readonly string[]).includes(value)

type Parsed = { ok: true; value: Record<string, unknown> } | { ok: false; error: string }

/** Аргументы приходят JSON-строкой (так в схеме модели); объект тоже принимаем. Остальное не читается. */
export function parseArguments(raw: unknown): Parsed {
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
  return { ok: true, value: value as Record<string, unknown> }
}

export function checkArguments(raw: unknown): Checked {
  const parsed = parseArguments(raw)
  if (!parsed.ok) return parsed

  const { unit, min_turnover } = parsed.value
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

export interface PayGapArgs {
  unit?: string
  target_compa_ratio?: number
}

export const MIN_TARGET_COMPA = 0.5
export const MAX_TARGET_COMPA = 1.5

export function checkPayGapArguments(raw: unknown): { ok: true; args: PayGapArgs } | { ok: false; error: string } {
  const parsed = parseArguments(raw)
  if (!parsed.ok) return parsed

  const { unit, target_compa_ratio } = parsed.value
  const args: PayGapArgs = {}
  if (unit !== undefined && unit !== null) {
    if (!isUnitName(unit)) return { ok: false, error: `unit должен быть одним из: ${UNIT_NAMES.join(', ')}` }
    args.unit = unit
  }
  if (target_compa_ratio !== undefined && target_compa_ratio !== null) {
    if (typeof target_compa_ratio !== 'number' || !Number.isFinite(target_compa_ratio)) {
      return { ok: false, error: 'target_compa_ratio должен быть числом (например, 0.9)' }
    }
    // Модель любит писать 90 вместо 0,9: такое лучше отвергнуть, чем посчитать ерунду.
    if (target_compa_ratio < MIN_TARGET_COMPA || target_compa_ratio > MAX_TARGET_COMPA) {
      return { ok: false, error: `target_compa_ratio должен быть от ${MIN_TARGET_COMPA} до ${MAX_TARGET_COMPA} (например, 0.9), не в процентах` }
    }
    args.target_compa_ratio = target_compa_ratio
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

// --- pay_gap_cost: единственное место, где есть своя формула. Остальные цифры берутся из getSummary.
// Сценарий: оклады всех работающих в подразделении растут на один и тот же процент. Compa-ratio это среднее
// «оклад / середина вилки», при таком росте оно умножается на тот же коэффициент k, поэтому k = цель / текущий,
// а добавка к ФОТ (он месячный) = ФОТ × (k − 1). Подразделение, которое на экране уже не ниже цели, стоит 0.
export function payGapCost(fot: number, compaRatio: number | null, target: number) {
  if (compaRatio === null || compaRatio <= 0) return null
  if (Math.round(compaRatio * 100) >= Math.round(target * 100)) return { raisePercent: 0, perMonth: 0 }
  const k = target / compaRatio
  return { raisePercent: (k - 1) * 100, perMonth: fot * (k - 1) }
}

export async function payGap(db: Db, { unit, target_compa_ratio }: PayGapArgs) {
  await ensureSeeded(db)
  const summary = await getSummary(db, null)
  if (summary === null || summary === 'unknown-unit') return null

  const target = target_compa_ratio ?? COMPA_WARNING_RATIO
  const rows = summary.byUnit
    .filter((row) => unit === undefined || row.name === unit)
    .map((row) => ({ row, cost: payGapCost(row.fot, row.compaRatio, target) }))

  const perMonth = rows.reduce((total, { cost }) => total + (cost?.perMonth ?? 0), 0)
  return {
    period: { as_of: summary.period.asOf },
    method: 'Оценка: оклады всех работающих в подразделении растут на один и тот же процент, пока средний compa-ratio не достигнет цели. Это не бюджет и не прогноз',
    target_compa_ratio: formatRatio(target),
    target_is_demo_rule: Math.round(target * 100) === Math.round(COMPA_WARNING_RATIO * 100),
    found: rows.length,
    units: rows.map(({ row, cost }) => ({
      name: row.name,
      compa_ratio: formatRatio(row.compaRatio),
      payroll_per_month: formatMoney(round(row.fot, 0)),
      raise_percent: cost === null ? formatPercent(null) : formatPercent(cost.raisePercent),
      cost_per_month: cost === null ? formatMoney(null) : formatMoney(round(cost.perMonth, 0)),
      cost_per_year: cost === null ? formatMoney(null) : formatMoney(round(cost.perMonth * 12, 0)),
    })),
    // Итог считается кодом: модель не должна складывать суммы подразделений сама.
    total: {
      units_below_target: rows.filter(({ cost }) => cost !== null && cost.perMonth > 0).length,
      cost_per_month: formatMoney(round(perMonth, 0)),
      cost_per_year: formatMoney(round(perMonth * 12, 0)),
    },
  }
}

// --- get_time: время с часов сервера. Модель его сама не знает и считать не должна, поэтому отдаём готовые строки.
const TIME_ZONE = 'Asia/Almaty' // Казахстан, как и тенге в данных; без перехода на летнее время

export function getTime(now: Date) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('ru-RU', { timeZone: TIME_ZONE, ...options })
  const date = format({ dateStyle: 'long' }).format(now) // «16 декабря 2026 г.»
  const time = format({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' }).format(now) // «14:31:07»
  const offset = format({ timeZoneName: 'shortOffset' }).formatToParts(now).find((part) => part.type === 'timeZoneName')?.value
  return {
    utc: `${now.toISOString().slice(0, 19)}Z`,
    almaty: `${date}, ${time}`,
    almaty_time_zone: `Алматы, ${(offset ?? 'GMT+5').replace('GMT', 'UTC')}`,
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

/** Выполняет одну функцию, о которой попросила модель. `sent` это аргументы, которые вернутся модели: только проверенные, иначе {}. */
async function runTool(name: string, rawArguments: unknown, db: Db, now: () => Date) {
  const failed = (error: string, sent = '{}') => ({
    sent,
    entry: { name: name.slice(0, 60), arguments: sent, ok: false, units: null, error } satisfies ConsultantCall,
    content: toolContent({ error }),
  })

  if (name === FIND_UNITS_TOOL.function.name) {
    const checked = checkArguments(rawArguments)
    if (!checked.ok) return failed(checked.error)
    const sent = JSON.stringify(checked.args)
    const found = await findUnits(db, checked.args)
    if (found === null) return failed('Данных пока нет', sent)
    return { sent, entry: { name, arguments: sent, ok: true, units: found.found, error: null } satisfies ConsultantCall, content: toolContent(found) }
  }

  if (name === PAY_GAP_COST_TOOL.function.name) {
    const checked = checkPayGapArguments(rawArguments)
    if (!checked.ok) return failed(checked.error)
    const sent = JSON.stringify(checked.args)
    const found = await payGap(db, checked.args)
    if (found === null) return failed('Данных пока нет', sent)
    return { sent, entry: { name, arguments: sent, ok: true, units: found.found, error: null } satisfies ConsultantCall, content: toolContent(found) }
  }

  if (name === GET_TIME_TOOL.function.name) {
    // Параметров нет: нечитаемые аргументы отвергаются так же, как у find_units; лишние поля отбрасываются.
    const parsed = parseArguments(rawArguments)
    if (!parsed.ok) return failed(parsed.error)
    // units: null, потому что подразделений функция не возвращает.
    return { sent: '{}', entry: { name, arguments: '{}', ok: true, units: null, error: null } satisfies ConsultantCall, content: toolContent(getTime(now())) }
  }

  return failed('Такой функции нет. Доступны только find_units, pay_gap_cost и get_time')
}

/** `now` подменяется в тестах: время должно быть известно заранее. */
export async function consult(ai: ChatModel, db: Db, question: string, now: () => Date = () => new Date()): Promise<ConsultResult> {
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
        tools: TOOLS,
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
      const { sent, entry, content } = await runTool(name, call.arguments, db, now)
      echoed.push({ id: call.id, type: 'function', function: { name, arguments: sent } })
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
