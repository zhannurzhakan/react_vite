import { useCallback, useEffect, useState } from 'react'
import { isValidItem, MAX_QUANTITY, type CartItem } from '../shared/order.ts'

const STORAGE_KEY = 'cart'

function load(): CartItem[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter(isValidItem) : []
  } catch {
    return []
  }
}

export function useCart() {
  const [items, setItems] = useState(load)

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(items))
    } catch {
      // Хранилище недоступно: корзина живёт до перезагрузки страницы.
    }
  }, [items])

  const add = useCallback((id: string) => {
    setItems((current) =>
      current.some((item) => item.id === id)
        ? current.map((item) =>
            item.id === id
              ? { id, quantity: Math.min(item.quantity + 1, MAX_QUANTITY) }
              : item,
          )
        : [...current, { id, quantity: 1 }],
    )
  }, [])

  const setQuantity = useCallback((id: string, quantity: number) => {
    setItems((current) =>
      quantity < 1
        ? current.filter((item) => item.id !== id)
        : current.map((item) =>
            item.id === id ? { id, quantity: Math.min(quantity, MAX_QUANTITY) } : item,
          ),
    )
  }, [])

  const clear = useCallback(() => setItems([]), [])
  const count = items.reduce((sum, item) => sum + item.quantity, 0)

  return { items, count, add, setQuantity, clear }
}

export type Cart = ReturnType<typeof useCart>
