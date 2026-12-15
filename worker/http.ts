// Ответы API. Данные меняются только при перегенерации, но кэш не нужен: запросов мало.
const headers = { 'Cache-Control': 'no-store' }

export const json = (body: unknown, status = 200) => Response.json(body, { status, headers })

export const fail = (status: number, error: string) => json({ error }, status)
