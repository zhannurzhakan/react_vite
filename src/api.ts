// Единственное место, где сайт обращается к серверу: только /api.
import type {
  ApiError,
  ConsultantHistoryResponse,
  ConsultantResponse,
  RaiseDraft,
  RaiseRequestResponse,
  ReseedResponse,
  SummaryResponse,
} from '../shared/api.ts'
import { getClientId } from './clientId.ts'

export class ApiRequestError extends Error {
  status: number

  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init)
  const body: unknown = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiRequestError(response.status, (body as ApiError | null)?.error ?? 'Не удалось выполнить запрос')
  }
  // Например, в `npm run preview` на старом macOS API нет, и вместо JSON приходит страница сайта.
  if (body === null) throw new ApiRequestError(response.status, 'API недоступен: сервер вернул не JSON')
  return body as T
}

export const fetchSummary = (unitId: number | null, signal?: AbortSignal) =>
  request<SummaryResponse>(unitId === null ? '/api/summary' : `/api/summary?unit=${unitId}`, { signal })

/** Ключ уходит только в заголовок этого запроса и нигде не сохраняется. */
export const reseed = (key: string, seed?: number) =>
  request<ReseedResponse>('/api/admin/reseed', {
    method: 'POST',
    headers: { 'X-Reset-Key': key, 'Content-Type': 'application/json' },
    body: JSON.stringify(seed === undefined ? {} : { seed }),
  })

// Идентификатор браузера включает память консультанта: по нему сервер находит прежние вопросы.
export const askConsultant = (question: string, signal?: AbortSignal) =>
  request<ConsultantResponse>('/api/consultant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Client-Id': getClientId() },
    body: JSON.stringify({ question }),
    signal,
  })

/** «Подтвердить»: уходят только подразделение и процент. Сумму сервер считает заново и из запроса не берёт. */
export const confirmRaise = ({ unit, percent }: Pick<RaiseDraft, 'unit' | 'percent'>, signal?: AbortSignal) =>
  request<RaiseRequestResponse>('/api/raise-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ unit, percent }),
    signal,
  })

export const fetchConsultantHistory = (signal?: AbortSignal) =>
  request<ConsultantHistoryResponse>('/api/consultant/history', { headers: { 'X-Client-Id': getClientId() }, signal })
