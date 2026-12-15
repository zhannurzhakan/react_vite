// Worker: читает данные из D1 и отдаёт агрегаты. Сайт ходит только в /api.
export interface Env {
  DB: D1Database
}

function fail(status: number, error: string) {
  return Response.json({ error }, { status })
}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/health') {
      if (request.method !== 'GET') return fail(405, 'Метод не поддерживается')
      return Response.json({ ok: true })
    }

    return fail(404, 'Не найдено')
  },
} satisfies ExportedHandler<Env>
