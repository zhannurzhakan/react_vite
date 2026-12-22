// Урок 17: история с сервера не хранит черновики заявок (их не сохраняют в базе), поэтому при повторном
// открытии окна черновики надо переносить из того, что уже показано, иначе карточка с кнопками пропадает.
import type { ConsultantExchange, RaiseDraft } from '../shared/api.ts'

/** Запись в окне: из истории или только что полученный ответ (id < 0, до следующей загрузки истории). */
export type Shown = ConsultantExchange & {
  saved?: boolean
  drafts?: RaiseDraft[]
  /** Ключ React, если запись уже заменена на серверную: карточка не пересоздаётся и помнит «принята» или «отменён». */
  key?: number
}

/**
 * История с сервера плюс то, чего в ней нет: черновики уже показанных ответов и ответы, которые сервер не запомнил.
 * Ничего не пишет в хранилище: черновики живут, пока открыта страница.
 */
export function mergeHistory(messages: ConsultantExchange[], current: Shown[]): Shown[] {
  const withDrafts = current.filter((item) => item.drafts && item.saved !== false)
  const used = new Set<Shown>()
  const merged: Shown[] = new Array(messages.length)

  // С конца: у одинаковых вопросов и ответов свежая запись достаётся свежему черновику.
  for (let index = messages.length - 1; index >= 0; index -= 1) {
    const message = messages[index]
    const known =
      withDrafts.find((item) => !used.has(item) && item.id === message.id) ??
      withDrafts.findLast((item) => !used.has(item) && item.id < 0 && item.question === message.question && item.answer === message.answer)
    if (known) used.add(known)
    merged[index] = known ? { ...message, drafts: known.drafts, key: known.key ?? known.id } : message
  }

  return [...merged, ...current.filter((item) => item.id < 0 && !item.saved)]
}
