import type { ChatModel } from './consultant.ts'

export interface Env {
  DB: D1Database
  /** Workers AI. Нет, если binding недоступен (например, локально без ключей): тогда консультант отвечает «недоступен». */
  AI?: ChatModel
  /** Секрет Cloudflare: ключ для перегенерации данных. Без него перегенерация закрыта. */
  RESET_KEY?: string
}
