import { useCallback, useEffect, useState } from 'react'
import type { SummaryResponse } from '../shared/api.ts'
import { fetchSummary } from './api.ts'

/** Загружает сводку; при смене подразделения старые данные остаются на экране, пока идёт запрос. */
export function useSummary(unitId: number | null) {
  const [data, setData] = useState<SummaryResponse | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    setLoading(true)
    fetchSummary(unitId, controller.signal)
      .then((summary) => {
        setData(summary)
        setError(null)
        setLoading(false)
      })
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setError(reason instanceof Error ? reason.message : 'Не удалось загрузить данные')
        setLoading(false)
      })
    return () => controller.abort()
  }, [unitId, version])

  const reload = useCallback(() => setVersion((value) => value + 1), [])
  return { data, error, loading, reload }
}
