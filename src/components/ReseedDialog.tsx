import { useRef, useState } from 'react'
import { RefreshCw } from 'lucide-react'
import type { ReseedResponse } from '../../shared/api.ts'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Spinner } from '@/components/ui/spinner'
import { ApiRequestError, reseed } from '../api.ts'

const MAX_SEED = 4_294_967_295

/**
 * Диалог перегенерации данных. Это встроенный в браузер <dialog>, а не Radix: Radix при открытии
 * вставляет встроенный <style>, который запрещает наша политика CSP (public/_headers).
 * Ключ живёт только в состоянии компонента: не пишется в localStorage или адрес и стирается
 * при закрытии. Это не <form>, чтобы браузер не предлагал сохранить «пароль».
 */
export function ReseedDialog({ onDone }: { onDone: (result: ReseedResponse) => void }) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [key, setKey] = useState('')
  const [seedText, setSeedText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // Срабатывает при любом закрытии (кнопка, Esc, клик вне окна): ключ стирается.
  function handleClosed() {
    setKey('')
    setSeedText('')
    setError(null)
  }

  async function submit() {
    const text = seedText.trim()
    if (text && (!/^\d{1,10}$/.test(text) || Number(text) > MAX_SEED)) {
      setError('seed — целое число от 0 до 4 294 967 295 или пусто')
      return
    }
    if (!key) {
      setError('Введите секретный ключ')
      return
    }

    setBusy(true)
    setError(null)
    try {
      const result = await reseed(key, text ? Number(text) : undefined)
      setBusy(false)
      dialog.current?.close()
      onDone(result)
    } catch (reason) {
      setBusy(false)
      setError(
        reason instanceof ApiRequestError && reason.status === 403
          ? 'Неверный ключ'
          : reason instanceof Error
            ? reason.message
            : 'Не удалось перегенерировать данные',
      )
    }
  }

  const submitOnEnter = (event: React.KeyboardEvent) => {
    if (event.key === 'Enter' && !busy) void submit()
  }

  return (
    <>
      <Button variant="outline" className="h-11 md:h-9" onClick={() => dialog.current?.showModal()}>
        <RefreshCw />
        Перегенерировать
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby="reseed-title"
        aria-describedby="reseed-description"
        className="m-auto w-[calc(100%-2rem)] max-w-md rounded-lg border bg-background p-0 text-foreground shadow-lg backdrop:bg-black/50"
        onClose={handleClosed}
        // Пока идёт запрос, окно не закрывается ни по Esc, ни по клику вне окна.
        onCancel={(event) => busy && event.preventDefault()}
        onClick={(event) => event.target === event.currentTarget && !busy && dialog.current?.close()}
      >
        <div className="grid gap-4 p-6">
          <div className="grid gap-1.5">
            <h2 id="reseed-title" className="text-lg leading-none font-semibold">
              Перегенерировать данные
            </h2>
            <p id="reseed-description" className="text-sm text-muted-foreground">
              Все текущие данные будут заменены новыми синтетическими. Нужен секретный ключ.
            </p>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="reset-key">Секретный ключ</Label>
            <Input
              id="reset-key"
              type="password"
              autoComplete="off"
              spellCheck={false}
              className="h-11 md:h-9"
              value={key}
              onChange={(event) => setKey(event.target.value)}
              onKeyDown={submitOnEnter}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="reset-seed">Seed (необязательно)</Label>
            <Input
              id="reset-seed"
              inputMode="numeric"
              autoComplete="off"
              placeholder="случайный"
              className="h-11 md:h-9"
              value={seedText}
              onChange={(event) => setSeedText(event.target.value)}
              onKeyDown={submitOnEnter}
            />
          </div>
          {error && (
            <Alert variant="destructive" role="alert">
              <AlertDescription>{error}</AlertDescription>
            </Alert>
          )}
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" className="h-11 md:h-9" onClick={() => dialog.current?.close()} disabled={busy}>
              Отмена
            </Button>
            <Button className="h-11 md:h-9" onClick={() => void submit()} disabled={busy}>
              {busy && <Spinner />}
              Перегенерировать
            </Button>
          </div>
        </div>
      </dialog>
    </>
  )
}
