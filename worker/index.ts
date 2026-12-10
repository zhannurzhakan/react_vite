import {
  calculateTotals,
  isValidItem,
  validateCustomer,
  type Customer,
  type OrderResponse,
} from '../shared/order.ts'

const MAX_BODY_LENGTH = 20_000
const CUSTOMER_FIELDS: (keyof Customer)[] = ['name', 'phone', 'city', 'address', 'comment']

function fail(status: number, error: string, details?: unknown) {
  return Response.json({ error, details }, { status })
}

async function createOrder(request: Request) {
  const text = await request.text()
  if (text.length > MAX_BODY_LENGTH) return fail(413, 'Слишком большой заказ')

  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, 'Некорректный JSON')
  }

  const { customer, items } = (body ?? {}) as { customer?: Record<string, unknown>; items?: unknown }
  if (!customer || CUSTOMER_FIELDS.some((field) => typeof customer[field] !== 'string')) {
    return fail(400, 'Не заполнены данные покупателя')
  }
  const errors = validateCustomer(customer as unknown as Customer)
  if (Object.keys(errors).length) return fail(400, 'Проверьте данные покупателя', errors)
  if (!Array.isArray(items) || !items.length || !items.every(isValidItem)) {
    return fail(400, 'Проверьте состав заказа')
  }

  // Демо: заказ никуда не сохраняется. Сумма считается по ценам каталога,
  // а не по тому, что прислал браузер.
  const order: OrderResponse = {
    orderNumber: `NY-${crypto.randomUUID().slice(0, 8).toUpperCase()}`,
    total: calculateTotals(items).total,
  }
  return Response.json(order, { status: 201 })
}

export default {
  async fetch(request) {
    const { pathname } = new URL(request.url)

    if (pathname === '/api/orders') {
      if (request.method !== 'POST') return fail(405, 'Метод не поддерживается')
      return createOrder(request)
    }

    return fail(404, 'Не найдено')
  },
} satisfies ExportedHandler
