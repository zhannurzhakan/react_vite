export interface Env {
  DB: D1Database
  /** Секрет Cloudflare: ключ для перегенерации данных. Без него перегенерация закрыта. */
  RESET_KEY?: string
}
