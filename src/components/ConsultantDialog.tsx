import { useEffect, useRef, useState } from 'react'
import { Bot } from 'lucide-react'
import type { ConsultantCall, ConsultantExchange, RaiseDraft } from '../../shared/api.ts'
import { CONSULTANT_MAX_QUESTION } from '../../shared/types.ts'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { askConsultant, fetchConsultantHistory } from '../api.ts'
import { RaiseDraftCard } from './RaiseDraftCard.tsx'
import { TopicHints } from './TopicHints.tsx'

/** Запись из истории или только что полученный ответ (id < 0, до следующей загрузки истории). */
type Shown = ConsultantExchange & { saved?: boolean; drafts?: RaiseDraft[] }

const formatWhen = (iso: string) =>
  new Date(iso).toLocaleString('ru-RU', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** Что вернула функция, одной строкой. */
function callResult(call: ConsultantCall) {
  if (call.name === 'search_history') return `найдено прежних записей: ${call.units}`
  if (call.name === 'prepare_raise') return 'вернул черновик заявки'
  return call.units === null ? 'вернул время' : `вернул подразделений: ${call.units}`
}

/** Одна строка журнала: что попросила модель и сколько подразделений вернул код. */
function CallRow({ call }: { call: ConsultantCall }) {
  return (
    <li className="grid gap-0.5 text-sm">
      <code className="font-mono text-xs break-all">
        {call.name}({call.arguments === '{}' ? '' : call.arguments})
      </code>
      <span className={call.ok ? 'text-muted-foreground' : 'text-destructive'}>
        {call.ok ? callResult(call) : `ошибка: ${call.error}`}
      </span>
    </li>
  )
}

/**
 * Окно консультанта на встроенном <dialog>, как ReseedDialog: Radix вставляет встроенный <style>,
 * а наша политика CSP (public/_headers) его запрещает. Ответ показывается текстом, не разметкой.
 */
export function ConsultantDialog() {
  const dialog = useRef<HTMLDialogElement>(null)
  const request = useRef<AbortController | null>(null)
  const [question, setQuestion] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [exchanges, setExchanges] = useState<Shown[]>([])
  // Сколько вопросов сервер запомнил к последней загрузке истории: больше, чем показано, если их больше 50.
  const [serverTotal, setServerTotal] = useState(0)
  const [historyError, setHistoryError] = useState(false)
  const [notRemembered, setNotRemembered] = useState(false)
  const end = useRef<HTMLLIElement>(null)
  const loading = useRef<AbortController | null>(null)

  // Прокрутка к последнему ответу.
  useEffect(() => {
    end.current?.scrollIntoView?.({ block: 'nearest' })
  }, [exchanges])

  // Прошлые вопросы подгружаются при каждом открытии окна: так видно и то, что спрашивали вчера.
  function open() {
    dialog.current?.showModal()
    loading.current?.abort()
    const controller = new AbortController()
    loading.current = controller
    setHistoryError(false)
    fetchConsultantHistory(controller.signal)
      .then((history) => {
        if (controller.signal.aborted) return
        // Свежие ответы, которые сервер запомнил, уже пришли в истории; остаются только не запомненные.
        setExchanges((current) => [...history.messages, ...current.filter((item) => item.id < 0 && !item.saved)])
        setServerTotal(history.total)
      })
      .catch(() => {
        if (!controller.signal.aborted) setHistoryError(true)
      })
  }

  // Закрытие обрывает запрос: ответ уже никому не нужен.
  function handleClosed() {
    request.current?.abort()
    loading.current?.abort()
    setBusy(false)
  }

  async function submit(text = question) {
    const trimmed = text.trim()
    if (!trimmed) {
      setError('Введите вопрос')
      return
    }
    if (Array.from(trimmed).length > CONSULTANT_MAX_QUESTION) {
      setError(`Вопрос длиннее ${CONSULTANT_MAX_QUESTION} символов`)
      return
    }

    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setBusy(true)
    setError(null)
    try {
      const response = await askConsultant(trimmed, controller.signal)
      if (!controller.signal.aborted) {
        // Локальная запись до следующей загрузки истории: отрицательный id отличает её от серверных.
        const entry = {
          id: -Date.now(),
          createdAt: new Date().toISOString(),
          question: trimmed,
          answer: response.answer,
          calls: response.calls,
          saved: response.memory.enabled,
          drafts: response.drafts,
        }
        setExchanges((current) => [...current, entry])
        setNotRemembered(!response.memory.enabled)
        setQuestion('')
      }
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : 'Консультант временно недоступен')
    } finally {
      if (request.current === controller) setBusy(false)
    }
  }

  const length = Array.from(question).length
  const total = serverTotal + exchanges.filter((item) => item.id < 0 && item.saved).length

  return (
    <>
      <Button variant="outline" className="h-11 md:h-9" onClick={open}>
        <Bot />
        Консультант
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="consultant-title"
        aria-describedby="consultant-description"
        className="m-auto max-h-[calc(100svh-2rem)] w-[calc(100%-2rem)] max-w-xl overflow-y-auto rounded-lg border bg-background p-0 text-foreground shadow-lg backdrop:bg-black/50"
        onClose={handleClosed}
        onClick={(event) => event.target === event.currentTarget && dialog.current?.close()}
      >
        <div className="grid gap-4 p-6">
          <div className="grid gap-1.5">
            <h2 id="consultant-title" className="text-lg leading-none font-semibold">
              Консультант по HR-данным
            </h2>
            <p id="consultant-description" className="text-sm text-muted-foreground">
              Отвечает по подразделениям SAMGAU и помнит прежние вопросы, в том числе вчерашние. Цифры берёт из функции, а не из памяти модели. Данные вымышленные.
            </p>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="consultant-question">Вопрос</Label>
            <Textarea
              id="consultant-question"
              maxLength={CONSULTANT_MAX_QUESTION}
              placeholder="Например: где самая высокая текучесть?"
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' && (event.metaKey || event.ctrlKey) && !busy) void submit()
              }}
            />
            <span className="justify-self-end text-xs text-muted-foreground tabular-nums">
              {length} / {CONSULTANT_MAX_QUESTION}
            </span>
          </div>

          <div className="grid gap-2">
            <h3 className="text-sm font-medium">Подсказки по темам</h3>
            <TopicHints
              disabled={busy}
              onAsk={(text) => {
                setQuestion(text)
                void submit(text)
              }}
            />
          </div>

          {error && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          {historyError && (
            <p className="text-sm text-muted-foreground">Не удалось загрузить прошлые вопросы. Новые консультант всё равно запомнит.</p>
          )}
          {notRemembered && (
            <Alert role="status">
              <AlertDescription>Память сейчас недоступна: этого вопроса консультант не запомнил.</AlertDescription>
            </Alert>
          )}

          <div aria-live="polite" aria-busy={busy} className="grid gap-4">
            {exchanges.length > 0 && (
              <section aria-label="Разговор" className="grid gap-3">
                <h3 className="text-sm font-medium">
                  Разговор
                  <span className="ml-2 font-normal text-muted-foreground">
                    {total > exchanges.length ? `последние ${exchanges.length} из ${total}, остальные консультант тоже помнит` : `вопросов: ${exchanges.length}`}
                  </span>
                </h3>
                <ol className="grid max-h-80 gap-4 overflow-y-auto rounded-md border p-3">
                  {exchanges.map((item) => (
                    <li key={item.id} className="grid gap-1.5">
                      <p className="text-sm">
                        <span className="mr-2 text-xs text-muted-foreground tabular-nums">{formatWhen(item.createdAt)}</span>
                        <span className="font-medium">{item.question}</span>
                      </p>
                      <p className="text-sm whitespace-pre-wrap">{item.answer}</p>
                      {item.drafts?.map((draft, index) => (
                        <RaiseDraftCard key={index} draft={draft} />
                      ))}
                      <details className="text-sm">
                        <summary className="cursor-pointer text-xs text-muted-foreground">Журнал вызовов</summary>
                        {item.calls.length === 0 ? (
                          <p className="mt-2 text-sm text-muted-foreground">без функции</p>
                        ) : (
                          <ul className="mt-2 grid gap-2 rounded-md bg-muted/40 p-3">
                            {item.calls.map((call, index) => (
                              <CallRow key={index} call={call} />
                            ))}
                          </ul>
                        )}
                      </details>
                    </li>
                  ))}
                  <li ref={end} aria-hidden="true" />
                </ol>
              </section>
            )}
          </div>

          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-11 md:h-9" onClick={() => dialog.current?.close()}>
              Закрыть
            </Button>
            <Button className="h-11 md:h-9" onClick={() => void submit()} disabled={busy}>
              {busy && <Spinner />}
              Спросить
            </Button>
          </div>
        </div>
      </dialog>
    </>
  )
}
