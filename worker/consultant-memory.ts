// Память консультанта: вопросы и ответы хранятся в D1 по идентификатору браузера и доживают до следующего дня.
// Модели уходят последние вопросы целиком, более ранние кратко, а всё остальное она находит функцией search_history.
import type { ConsultantCall, ConsultantExchange, ConsultantHistoryResponse } from '../shared/api.ts'
import type { Db } from './db.ts'

/** Сколько последних обменов (вопрос и ответ) уходит модели целиком. */
export const RECENT_EXCHANGES = 10
/** Сколько ещё более ранних уходит сводкой в одну строку. */
export const DIGEST_EXCHANGES = 40
/** Сколько последних обменов сайт получает при открытии окна. */
export const HISTORY_PAGE = 50
/** Сколько находок возвращает поиск. */
export const SEARCH_RESULTS = 5
export const MAX_SEARCH_WORDS = 5

const CLIENT_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

/** Идентификатор браузера: UUID. Это не пароль и не личные данные, но и не угадывается. */
export const isClientId = (value: unknown): value is string => typeof value === 'string' && CLIENT_ID.test(value)

/** Обмен для модели. `calls` есть у последних обменов и сводки: по ним видно, что и по какому подразделению считалось. */
export type RememberedExchange = Pick<ConsultantExchange, 'createdAt' | 'question' | 'answer'> & { calls?: ConsultantCall[] }

export interface MemoryContext {
  /** Всего обменов у этого пользователя. */
  total: number
  /** Последние, от старых к новым. */
  recent: RememberedExchange[]
  /** Те, что были до них, от старых к новым. */
  older: RememberedExchange[]
  /** Сколько самых ранних не вошло ни в `recent`, ни в `older`: их можно найти только поиском. */
  hidden: number
}

interface Row {
  id: number
  created_at: string
  question: string
  answer: string
  calls: string
}

function parseCalls(text: string): ConsultantCall[] {
  try {
    const value: unknown = JSON.parse(text)
    return Array.isArray(value) ? (value as ConsultantCall[]) : []
  } catch {
    return []
  }
}

const toExchange = (row: Row): ConsultantExchange => ({
  id: row.id,
  createdAt: row.created_at,
  question: row.question,
  answer: row.answer,
  calls: parseCalls(row.calls),
})

const countFor = async (db: Db, clientId: string) =>
  (await db.prepare('SELECT count(*) AS n FROM consultant_messages WHERE client_id = ?').bind(clientId).first<{ n: number }>())?.n ?? 0

export async function saveExchange(
  db: Db,
  clientId: string,
  exchange: { createdAt: string; question: string; answer: string; calls: ConsultantCall[] },
) {
  await db
    .prepare(
      'INSERT INTO consultant_messages (client_id, created_at, question, answer, calls, search_text) VALUES (?, ?, ?, ?, ?, ?)',
    )
    .bind(
      clientId,
      exchange.createdAt,
      exchange.question,
      exchange.answer,
      JSON.stringify(exchange.calls),
      `${exchange.question}\n${exchange.answer}`.toLowerCase(),
    )
    .run()
}

export async function loadContext(db: Db, clientId: string): Promise<MemoryContext> {
  const total = await countFor(db, clientId)
  const { results } = await db
    .prepare(
      'SELECT created_at, question, answer, calls FROM consultant_messages WHERE client_id = ? ORDER BY id DESC LIMIT ?',
    )
    .bind(clientId, RECENT_EXCHANGES + DIGEST_EXCHANGES)
    .all<Pick<Row, 'created_at' | 'question' | 'answer' | 'calls'>>()

  const latest = results
    .map((row) => ({ createdAt: row.created_at, question: row.question, answer: row.answer, calls: parseCalls(row.calls) }))
    .reverse()
  const recent = latest.slice(-RECENT_EXCHANGES)
  const older = latest.slice(0, latest.length - recent.length)
  return { total, recent, older, hidden: Math.max(0, total - latest.length) }
}

/** Для окна консультанта: последние обмены от старых к новым. */
export async function listHistory(db: Db, clientId: string): Promise<ConsultantHistoryResponse> {
  const total = await countFor(db, clientId)
  const { results } = await db
    .prepare('SELECT id, created_at, question, answer, calls FROM consultant_messages WHERE client_id = ? ORDER BY id DESC LIMIT ?')
    .bind(clientId, HISTORY_PAGE)
    .all<Row>()
  return { total, messages: results.map(toExchange).reverse() }
}

// Русские окончания меняются («текучесть», «текучести»), поэтому у длинных слов отрезаем два последних символа.
const stem = (word: string) => (word.length > 5 ? word.slice(0, -2) : word)

/** Слова для поиска: только буквы и цифры, поэтому в LIKE не попадут `%`, `_` и `\`. */
export function searchWords(query: string) {
  const words = query
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word.length >= 2)
    .map(stem)
  return [...new Set(words)].slice(0, MAX_SEARCH_WORDS)
}

/** Прежние обмены, где есть все слова запроса; самые свежие первыми. Ищет по всей истории пользователя. */
export async function searchHistory(db: Db, clientId: string, query: string): Promise<RememberedExchange[]> {
  const words = searchWords(query)
  if (words.length === 0) return []
  const where = words.map(() => 'search_text LIKE ?').join(' AND ')
  const { results } = await db
    .prepare(
      `SELECT created_at, question, answer FROM consultant_messages WHERE client_id = ? AND ${where} ORDER BY id DESC LIMIT ?`,
    )
    .bind(clientId, ...words.map((word) => `%${word}%`), SEARCH_RESULTS)
    .all<Pick<Row, 'created_at' | 'question' | 'answer'>>()
  return results.map((row) => ({ createdAt: row.created_at, question: row.question, answer: row.answer }))
}
