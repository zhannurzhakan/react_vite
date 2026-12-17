import { useRef, useState } from 'react'
import { Bot } from 'lucide-react'
import type { ConsultantCall, ConsultantResponse } from '../../shared/api.ts'
import { CONSULTANT_MAX_QUESTION } from '../../shared/types.ts'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
import { askConsultant } from '../api.ts'

const EXAMPLES = ['Где самая высокая текучесть?', 'Покажи ТОиР', 'У кого текучесть выше 15 %?']

/** Одна строка журнала: что попросила модель и сколько подразделений вернул код. */
function CallRow({ call }: { call: ConsultantCall }) {
  return (
    <li className="grid gap-0.5 text-sm">
      <code className="font-mono text-xs break-all">
        {call.name}({call.arguments === '{}' ? '' : call.arguments})
      </code>
      <span className={call.ok ? 'text-muted-foreground' : 'text-destructive'}>
        {call.ok ? (call.units === null ? 'вернул время' : `вернул подразделений: ${call.units}`) : `ошибка: ${call.error}`}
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
  const [result, setResult] = useState<ConsultantResponse | null>(null)

  // Закрытие обрывает запрос: ответ уже никому не нужен.
  function handleClosed() {
    request.current?.abort()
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
    setResult(null)
    try {
      const response = await askConsultant(trimmed, controller.signal)
      if (!controller.signal.aborted) setResult(response)
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : 'Консультант временно недоступен')
    } finally {
      if (request.current === controller) setBusy(false)
    }
  }

  const length = Array.from(question).length

  return (
    <>
      <Button variant="outline" className="h-11 md:h-9" onClick={() => dialog.current?.showModal()}>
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
              Отвечает по подразделениям SAMGAU. Цифры берёт из функции, а не из памяти модели. Данные вымышленные.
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
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                {EXAMPLES.map((example) => (
                  <Button
                    key={example}
                    variant="outline"
                    size="sm"
                    disabled={busy}
                    onClick={() => {
                      setQuestion(example)
                      void submit(example)
                    }}
                  >
                    {example}
                  </Button>
                ))}
              </div>
              <span className="text-xs text-muted-foreground tabular-nums">
                {length} / {CONSULTANT_MAX_QUESTION}
              </span>
            </div>
          </div>

          {error && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}

          <div aria-live="polite" aria-busy={busy} className="grid gap-4">
            {result && (
              <>
                <section aria-label="Ответ" className="grid gap-1.5">
                  <h3 className="text-sm font-medium">Ответ</h3>
                  <p className="text-sm whitespace-pre-wrap">{result.answer}</p>
                </section>
                <section aria-label="Журнал вызовов" className="grid gap-2 rounded-md border bg-muted/40 p-3">
                  <h3 className="text-sm font-medium">Журнал</h3>
                  {result.calls.length === 0 ? (
                    <p className="text-sm text-muted-foreground">без функции</p>
                  ) : (
                    <ul className="grid gap-2">
                      {result.calls.map((call, index) => (
                        <CallRow key={index} call={call} />
                      ))}
                    </ul>
                  )}
                </section>
              </>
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
