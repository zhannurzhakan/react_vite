// Урок 17: заявка на повышение окладов. Функция prepare_raise только готовит черновик (raiseDraft),
// заявка «создаётся» отдельным запросом POST /api/raise-requests по кнопке «Подтвердить» на сайте.
// У модели функции подтверждения нет. Сервер при подтверждении ничего не берёт из запроса, кроме подразделения и процента:
// проверяет их заново и сам считает сумму тем же raiseDraft. Имена, телефоны и сама заявка нигде не хранятся.
import type { RaiseDraft, RaiseRequestResponse } from '../shared/api.ts'
import { MAX_RAISE_PERCENT, MIN_RAISE_PERCENT, UNIT_NAMES } from '../shared/types.ts'
import type { Db } from './db.ts'
import type { Env } from './env.ts'
import { fail, json } from './http.ts'
import { indexCost } from './hr-scenarios.ts'
import { ensureSeeded } from './seed/index.ts'
import { getSummary } from './summary.ts'

const MAX_BODY_LENGTH = 2000

export interface RaiseArgs {
  unit: string
  percent: number
}

export type RaiseChecked = { ok: true; args: RaiseArgs } | { ok: false; error: string }

/** Одна проверка и для аргументов от модели, и для запроса «Подтвердить» с сайта. */
export function checkRaise(unit: unknown, percent: unknown): RaiseChecked {
  if (typeof unit !== 'string' || !(UNIT_NAMES as readonly string[]).includes(unit)) {
    return { ok: false, error: `unit обязателен и должен быть одним из: ${UNIT_NAMES.join(', ')}` }
  }
  if (typeof percent !== 'number' || !Number.isInteger(percent) || percent < MIN_RAISE_PERCENT || percent > MAX_RAISE_PERCENT) {
    return { ok: false, error: `percent обязателен и должен быть целым числом от ${MIN_RAISE_PERCENT} до ${MAX_RAISE_PERCENT}` }
  }
  return { ok: true, args: { unit, percent } }
}

/** Подразделение, процент и суммы по данным базы. null, если данных нет. Формула та же, что у pay_scenario kind=index. */
export async function raiseDraft(db: Db, { unit, percent }: RaiseArgs): Promise<RaiseDraft | null> {
  await ensureSeeded(db)
  const summary = await getSummary(db, null)
  if (summary === null || summary === 'unknown-unit') return null
  const row = summary.byUnit.find((item) => item.name === unit)
  if (!row) return null
  const cost = indexCost(row.fot, percent)
  // Округление до тенге, как в pay_scenario (там сначала round, потом формат).
  return { unit, percent, payrollPerMonth: Math.round(row.fot), costPerMonth: Math.round(cost.perMonth), costPerYear: Math.round(cost.perYear) }
}

/** Номер для показа: «RZ-» и шесть цифр. Он нигде не сохраняется. */
function demoNumber() {
  const [random] = crypto.getRandomValues(new Uint32Array(1))
  return `RZ-${String(random % 1_000_000).padStart(6, '0')}`
}

// --- HTTP: POST /api/raise-requests {unit, percent}.
export async function handleRaiseRequest(request: Request, env: Env) {
  if (request.method !== 'POST') return fail(405, 'Метод не поддерживается')

  const text = await request.text()
  if (text.length > MAX_BODY_LENGTH) return fail(413, 'Слишком большой запрос')
  let body: unknown
  try {
    body = JSON.parse(text)
  } catch {
    return fail(400, 'Некорректный JSON')
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return fail(400, 'Тело запроса должно быть JSON-объектом')

  // Читаем только unit и percent. Любые суммы и прочие поля в запросе игнорируются.
  const { unit, percent } = body as Record<string, unknown>
  const checked = checkRaise(unit, percent)
  if (!checked.ok) return fail(400, checked.error)

  const draft = await raiseDraft(env.DB, checked.args)
  if (draft === null) return fail(503, 'Данных пока нет')
  return json({ ok: true, demo: true, number: demoNumber(), draft } satisfies RaiseRequestResponse)
}
