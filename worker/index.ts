// Worker: читает данные из D1 и отдаёт агрегаты. Сайт ходит только в /api.
export interface Env {
  DB: D1Database
}

function fail(status: number, error: string) {
  return Response.json({ error }, { status })
}

// Проверка, что база подключена и миграции применены.
async function health(env: Env) {
  try {
    const row = await env.DB.prepare('SELECT count(*) AS units FROM org_units').first<{ units: number }>()
    return Response.json({ ok: true, units: row?.units ?? 0 })
  } catch {
    return fail(503, 'База недоступна или в ней нет таблиц: примените миграции')
  }
}

export default {
  async fetch(request, env) {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/health') {
      if (request.method !== 'GET') return fail(405, 'Метод не поддерживается')
      return health(env)
    }

    return fail(404, 'Не найдено')
  },
} satisfies ExportedHandler<Env>
