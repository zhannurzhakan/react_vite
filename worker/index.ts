// Worker: читает данные из D1 и отдаёт агрегаты. Сайт ходит только в /api.
import { reseed } from './admin.ts'
import { handleConsultant, handleHistory } from './consultant.ts'
import type { Env } from './env.ts'
import { fail, json } from './http.ts'
import { handleRaiseRequest } from './raise.ts'
import { ensureSeeded } from './seed/index.ts'
import { getSummary } from './summary.ts'

export type { Env } from './env.ts'

// Проверка, что база подключена и миграции применены.
async function health(env: Env) {
  try {
    const row = await env.DB.prepare('SELECT count(*) AS units FROM org_units').first<{ units: number }>()
    return json({ ok: true, units: row?.units ?? 0 })
  } catch {
    return fail(503, 'База недоступна или в ней нет таблиц: примените миграции')
  }
}

async function summary(url: URL, env: Env) {
  // Подразделение — только целое число (или пусто / all): остальное отвергаем до обращения к базе.
  const param = url.searchParams.get('unit')
  let unitId: number | null = null
  if (param !== null && param !== '' && param !== 'all') {
    if (!/^\d{1,6}$/.test(param)) return fail(400, 'Некорректное подразделение')
    unitId = Number(param)
  }

  // Пустая база заполняется сама при первом обращении.
  await ensureSeeded(env.DB)
  const result = await getSummary(env.DB, unitId)
  if (result === 'unknown-unit') return fail(404, 'Подразделение не найдено')
  if (result === null) return fail(503, 'Данных пока нет')
  return json(result)
}

// Заглушка: формат файла описан в README, загрузка появится позже.
const importCsv = () =>
  json({ error: 'Импорт CSV пока не реализован. Формат файла описан в README.' }, 501)

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const get = request.method === 'GET'

    try {
      switch (url.pathname) {
        case '/api/health':
          return get ? await health(env) : fail(405, 'Метод не поддерживается')
        case '/api/summary':
          return get ? await summary(url, env) : fail(405, 'Метод не поддерживается')
        case '/api/consultant':
          return await handleConsultant(request, env)
        case '/api/consultant/history':
          return await handleHistory(request, env)
        case '/api/raise-requests':
          return await handleRaiseRequest(request, env)
        case '/api/admin/reseed':
          return await reseed(request, env)
        case '/api/import':
          return request.method === 'POST' ? importCsv() : fail(405, 'Метод не поддерживается')
        default:
          return fail(404, 'Не найдено')
      }
    } catch (error) {
      // Подробности только в журнал, наружу общий ответ.
      console.error(error)
      return fail(500, 'Внутренняя ошибка сервера')
    }
  },
} satisfies ExportedHandler<Env>
