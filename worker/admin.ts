// Закрытые действия. Перегенерация данных требует секретный ключ (секрет Cloudflare RESET_KEY).
import type { ReseedResponse } from '../shared/api.ts'
import type { Env } from './env.ts'
import { fail, json } from './http.ts'
import { seed_synthetic_data } from './seed/index.ts'

const MAX_BODY_LENGTH = 1000

async function sha256(text: string) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))
}

/** Сравнивает ключи за постоянное время: сначала хеши одинаковой длины, потом побайтово. */
export async function keyMatches(given: string | null, expected: string | undefined) {
  // Ключ не задан в окружении: перегенерация закрыта для всех.
  if (!given || !expected) return false
  const [a, b] = await Promise.all([sha256(given), sha256(expected)])
  let difference = 0
  for (let i = 0; i < a.length; i += 1) difference |= a[i] ^ b[i]
  return difference === 0
}

const randomSeed = () => crypto.getRandomValues(new Uint32Array(1))[0]

export async function reseed(request: Request, env: Env) {
  if (request.method !== 'POST') return fail(405, 'Метод не поддерживается')
  // Ключ проверяется до чтения тела: без него сервер отвечает 403 и больше ничего не делает.
  if (!(await keyMatches(request.headers.get('X-Reset-Key'), env.RESET_KEY))) {
    return fail(403, 'Нужен секретный ключ')
  }

  const text = await request.text()
  if (text.length > MAX_BODY_LENGTH) return fail(413, 'Слишком большой запрос')
  let seed = randomSeed()
  if (text.trim()) {
    let body: { seed?: unknown }
    try {
      body = JSON.parse(text)
    } catch {
      return fail(400, 'Некорректный JSON')
    }
    if (body.seed !== undefined && body.seed !== null) {
      if (typeof body.seed !== 'number' || !Number.isSafeInteger(body.seed)) {
        return fail(400, 'seed должен быть целым числом')
      }
      seed = body.seed
    }
  }

  const result = await seed_synthetic_data(env.DB, { reset: true, seed })
  return json({ ok: true, ...result } satisfies ReseedResponse)
}
