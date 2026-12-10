import { findProduct } from './catalog.ts'

export const FREE_DELIVERY_FROM = 15000
export const DELIVERY_PRICE = 1500
export const MAX_QUANTITY = 99

export interface CartItem {
  id: string
  quantity: number
}

export interface Customer {
  name: string
  phone: string
  city: string
  address: string
  comment: string
}

export type FieldErrors = Partial<Record<keyof Customer, string>>

export interface OrderRequest {
  customer: Customer
  items: CartItem[]
}

export interface OrderResponse {
  orderNumber: string
  total: number
}

export function calculateTotals(items: CartItem[]) {
  const subtotal = items.reduce(
    (sum, item) => sum + (findProduct(item.id)?.price ?? 0) * item.quantity,
    0,
  )
  const delivery = subtotal === 0 || subtotal >= FREE_DELIVERY_FROM ? 0 : DELIVERY_PRICE
  return { subtotal, delivery, total: subtotal + delivery }
}

export function validateCustomer(customer: Customer): FieldErrors {
  const errors: FieldErrors = {}
  if (customer.name.trim().length < 2) errors.name = 'Укажите имя'
  const digits = customer.phone.replace(/\D/g, '').length
  if (digits < 10 || digits > 15) errors.phone = 'Введите номер телефона полностью'
  if (customer.city.trim().length < 2) errors.city = 'Укажите город'
  if (customer.address.trim().length < 5) errors.address = 'Укажите улицу, дом и квартиру'
  return errors
}

export function isValidItem(item: unknown): item is CartItem {
  if (typeof item !== 'object' || item === null) return false
  const { id, quantity } = item as Record<string, unknown>
  return (
    typeof id === 'string' &&
    findProduct(id) !== undefined &&
    Number.isInteger(quantity) &&
    (quantity as number) >= 1 &&
    (quantity as number) <= MAX_QUANTITY
  )
}
