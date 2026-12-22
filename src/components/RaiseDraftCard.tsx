import { useEffect, useRef, useState } from 'react'
import type { RaiseDraft, RaiseRequestResponse } from '../../shared/api.ts'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/spinner'
import { confirmRaise } from '../api.ts'
import { formatMoney } from '../format.ts'

type State =
  | { step: 'draft' }
  | { step: 'sending' }
  | { step: 'cancelled' }
  | { step: 'done'; confirmed: RaiseRequestResponse }

/**
 * Черновик заявки на повышение окладов, который подготовила функция prepare_raise. Заявки ещё нет:
 * она «создаётся» только по кнопке «Подтвердить», отдельным запросом. Туда уходят подразделение и процент,
 * сумму сервер считает заново (и именно её показывает после подтверждения).
 */
export function RaiseDraftCard({ draft }: { draft: RaiseDraft }) {
  const [state, setState] = useState<State>({ step: 'draft' })
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)

  // Закрыли окно или убрали карточку: ответ на подтверждение уже никому не нужен.
  useEffect(() => () => request.current?.abort(), [])

  async function confirm() {
    request.current?.abort()
    const controller = new AbortController()
    request.current = controller
    setError(null)
    setState({ step: 'sending' })
    try {
      const confirmed = await confirmRaise(draft, controller.signal)
      if (!controller.signal.aborted) setState({ step: 'done', confirmed })
    } catch (reason) {
      if (controller.signal.aborted) return
      setError(reason instanceof Error ? reason.message : 'Не удалось подтвердить заявку')
      setState({ step: 'draft' })
    }
  }

  // После подтверждения суммы берём из ответа сервера, а не из черновика.
  const shown = state.step === 'done' ? state.confirmed.draft : draft
  const title =
    state.step === 'done' ? 'Заявка принята (демо)' : state.step === 'cancelled' ? 'Черновик отменён' : 'Черновик заявки на повышение окладов'

  return (
    <div role="group" aria-label={title} className="grid gap-3 rounded-md border bg-muted/40 p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <h4 className="text-sm font-medium">{title}</h4>
        {state.step === 'done' && <span className="font-mono text-sm tabular-nums">№ {state.confirmed.number}</span>}
        {(state.step === 'draft' || state.step === 'sending') && <span className="text-xs text-muted-foreground">пока не оформлена</span>}
      </div>

      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
        <dt className="text-muted-foreground">Подразделение</dt>
        <dd>{shown.unit}</dd>
        <dt className="text-muted-foreground">Повышение окладов</dt>
        <dd className="tabular-nums">{shown.percent} %</dd>
        <dt className="text-muted-foreground">Стоимость в месяц</dt>
        <dd className="tabular-nums">{formatMoney(shown.costPerMonth)}</dd>
        <dt className="text-muted-foreground">Стоимость в год</dt>
        <dd className="tabular-nums">{formatMoney(shown.costPerYear)}</dd>
      </dl>

      {error && (
        <Alert variant="destructive" role="alert">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {(state.step === 'draft' || state.step === 'sending') && (
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button variant="outline" className="h-11 md:h-9" disabled={state.step === 'sending'} onClick={() => setState({ step: 'cancelled' })}>
            Отменить
          </Button>
          <Button className="h-11 md:h-9" disabled={state.step === 'sending'} onClick={() => void confirm()}>
            {state.step === 'sending' && <Spinner />}
            Подтвердить
          </Button>
        </div>
      )}
      {state.step === 'done' && <p className="text-xs text-muted-foreground">Демонстрация: заявка никуда не отправлена и нигде не сохранена.</p>}
    </div>
  )
}
