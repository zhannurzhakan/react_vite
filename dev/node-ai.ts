// Замена binding AI для запуска Worker в Node (старый macOS, где не работает workerd).
// Удалённый binding (`dev: { remote: true }`) работает через workerd, поэтому здесь его нет:
// вместо него тот же вызов модели по REST API Workers AI. Нужны два значения в окружении:
//   CLOUDFLARE_ACCOUNT_ID=...  CLOUDFLARE_API_TOKEN=...  (токен с правом Workers AI)
// Без них консультант отвечает «временно недоступен». Ключи нигде не сохраняются.
import type { ChatModel } from '../worker/consultant.ts'

const ACCOUNT_ID = /^[0-9a-f]{32}$/i

export function createRestAi(
  { accountId, apiToken }: { accountId?: string; apiToken?: string },
  fetchImpl: typeof fetch = fetch,
): ChatModel | undefined {
  if (!accountId || !apiToken) return undefined
  if (!ACCOUNT_ID.test(accountId)) {
    console.warn('CLOUDFLARE_ACCOUNT_ID выглядит неверно (нужны 32 шестнадцатеричных символа): консультант выключен.')
    return undefined
  }

  return {
    async run(model, input) {
      const response = await fetchImpl(`https://api.cloudflare.com/client/v4/accounts/${accountId}/ai/run/${model}`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${apiToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      })
      // Только код ответа: тело и заголовки могут содержать лишнее.
      if (!response.ok) throw new Error(`Workers AI REST ответил ${response.status}`)
      const body: unknown = await response.json()
      // REST заворачивает результат в {result, success, errors}; binding отдаёт сам результат.
      return typeof body === 'object' && body !== null && 'result' in body ? body.result : body
    },
  }
}
