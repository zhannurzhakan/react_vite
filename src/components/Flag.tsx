import type { ReactNode } from 'react'
import type { Severity } from '../../shared/rules.ts'
import { cn } from '@/lib/utils'
import { MARK } from '../severity.ts'

const TONE: Partial<Record<Severity, string>> = {
  danger: 'bg-danger-bg text-danger',
  warning: 'bg-warning-bg text-warning',
}

/** Значение с подсветкой: цвет, знак и скрытая от глаз, но читаемая экранным диктором пометка. */
export function Flag({ severity, note, children }: { severity: Severity; note: string | null; children: ReactNode }) {
  const tone = TONE[severity]
  if (!tone || !note) return <>{children}</>
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium', tone)}>
      <span aria-hidden="true">{MARK[severity]}</span>
      {children}
      <span className="sr-only">, {note}</span>
    </span>
  )
}
