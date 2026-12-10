import { useState, type SubmitEvent } from 'react'
import { findProduct } from '../../shared/catalog.ts'
import {
  calculateTotals,
  FREE_DELIVERY_FROM,
  validateCustomer,
  type Customer,
  type FieldErrors,
  type OrderRequest,
  type OrderResponse,
} from '../../shared/order.ts'
import type { Cart } from '../cart.ts'
import { CloseIcon } from '../components/Icons.tsx'
import { Link } from '../components/Link.tsx'
import { OrnamentArt } from '../components/OrnamentArt.tsx'
import { Stepper } from '../components/Stepper.tsx'
import { formatPrice } from '../format.ts'

interface Field {
  name: keyof Customer
  label: string
  autoComplete: string
  type?: 'tel'
}

const fields: Field[] = [
  { name: 'name', label: 'Имя', autoComplete: 'name' },
  { name: 'phone', label: 'Телефон', autoComplete: 'tel', type: 'tel' },
  { name: 'city', label: 'Город', autoComplete: 'address-level2' },
  { name: 'address', label: 'Адрес доставки', autoComplete: 'street-address' },
]

const emptyCustomer: Customer = { name: '', phone: '', city: '', address: '', comment: '' }

interface Props {
  cart: Cart
  onOrdered: (order: OrderResponse) => void
}

export function CartPage({ cart, onOrdered }: Props) {
  const [customer, setCustomer] = useState(emptyCustomer)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [failure, setFailure] = useState('')
  const [sending, setSending] = useState(false)
  const { subtotal, delivery, total } = calculateTotals(cart.items)

  async function submit(event: SubmitEvent) {
    event.preventDefault()
    const found = validateCustomer(customer)
    setErrors(found)
    setFailure('')
    if (Object.keys(found).length) return

    setSending(true)
    try {
      const response = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ customer, items: cart.items } satisfies OrderRequest),
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      onOrdered((await response.json()) as OrderResponse)
    } catch {
      setFailure('Не удалось оформить заказ. Проверьте интернет и попробуйте ещё раз.')
    } finally {
      setSending(false)
    }
  }

  if (!cart.items.length) {
    return (
      <div className="empty">
        <h1>Корзина пока пуста</h1>
        <p>Самое время выбрать что-нибудь для ёлки.</p>
        <Link href="/" className="button">
          К игрушкам
        </Link>
      </div>
    )
  }

  return (
    <>
      <h1>Корзина</h1>
      <div className="checkout">
        <div className="cart-items">
          <div className="delivery">
            <p>
              {delivery ? (
                <>
                  До бесплатной доставки <b>{formatPrice(FREE_DELIVERY_FROM - subtotal)}</b>
                </>
              ) : (
                <b>Доставка бесплатная</b>
              )}
            </p>
            <progress max={FREE_DELIVERY_FROM} value={subtotal} aria-label="До бесплатной доставки" />
          </div>
          <ul className="lines">
            {cart.items.map(({ id, quantity }) => {
              const product = findProduct(id)
              if (!product) return null
              return (
                <li key={id} className="line">
                  <OrnamentArt product={product} decorative />
                  <div className="line-name">
                    <Link href={`/product/${id}`}>{product.name}</Link>
                    <span className="muted">{formatPrice(product.price)} за штуку</span>
                  </div>
                  <button
                    type="button"
                    className="remove"
                    aria-label={`Удалить: ${product.name}`}
                    onClick={() => cart.setQuantity(id, 0)}
                  >
                    <CloseIcon />
                  </button>
                  <Stepper
                    name={product.name}
                    quantity={quantity}
                    onChange={(next) => cart.setQuantity(id, next)}
                  />
                  <span className="price">{formatPrice(product.price * quantity)}</span>
                </li>
              )
            })}
          </ul>
        </div>

        <form className="order" onSubmit={submit} noValidate>
          <h2>Оформление</h2>
          <p className="notice">Демо-версия: заказ не передаётся продавцу и не оплачивается.</p>
          {fields.map(({ name, label, autoComplete, type }) => (
            <label key={name}>
              {label}
              <input
                type={type ?? 'text'}
                inputMode={type}
                autoComplete={autoComplete}
                value={customer[name]}
                aria-invalid={Boolean(errors[name])}
                onChange={(event) => setCustomer({ ...customer, [name]: event.target.value })}
              />
              {errors[name] && <span className="error">{errors[name]}</span>}
            </label>
          ))}
          <label>
            Комментарий к заказу
            <textarea
              rows={2}
              value={customer.comment}
              onChange={(event) => setCustomer({ ...customer, comment: event.target.value })}
            />
          </label>

          <dl className="totals">
            <dt>Товары</dt>
            <dd>{formatPrice(subtotal)}</dd>
            <dt>Доставка</dt>
            <dd>{delivery ? formatPrice(delivery) : 'Бесплатно'}</dd>
            <dt className="total">Итого</dt>
            <dd className="total">{formatPrice(total)}</dd>
          </dl>

          {failure && (
            <p className="error" role="alert">
              {failure}
            </p>
          )}
          <button type="submit" className="button" disabled={sending}>
            {sending ? 'Отправляем…' : 'Оформить заказ'}
          </button>
        </form>
      </div>
    </>
  )
}
