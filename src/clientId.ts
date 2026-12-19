// Анонимный идентификатор браузера для памяти консультанта: случайный UUID, без имени и почты.
// Лежит в localStorage: очистка данных сайта или другой браузер дают пустую память.
const KEY = 'samgau-consultant-client-id'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Если localStorage закрыт (приватный режим, запрет), идентификатор живёт до перезагрузки страницы.
let fallback: string | undefined

export function getClientId(): string {
  try {
    const stored = localStorage.getItem(KEY)
    if (stored && UUID.test(stored)) return stored
    const created = crypto.randomUUID()
    localStorage.setItem(KEY, created)
    return created
  } catch {
    fallback ??= crypto.randomUUID()
    return fallback
  }
}
