import { useState, type SubmitEvent } from 'react'
import { ShoppingBag, Trash2 } from 'lucide-react'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Field, FieldError, FieldGroup, FieldLabel } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Progress } from '@/components/ui/progress'
import { Separator } from '@/components/ui/separator'
import { Spinner } from '@/components/ui/spinner'
import { Textarea } from '@/components/ui/textarea'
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
import { EmptyState } from '../components/EmptyState.tsx'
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
      <EmptyState icon={<ShoppingBag />} title="Корзина пока пуста" action="К игрушкам">
        Самое время выбрать что-нибудь для ёлки.
      </EmptyState>
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-3xl font-semibold tracking-tight">Корзина</h1>
      <div className="grid grid-cols-1 items-start gap-4 md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] md:gap-6">
        <div className="flex flex-col gap-3">
          <Card className="py-4">
            <CardContent className="flex flex-col gap-2 px-4 text-sm">
              <p>{delivery ? `До бесплатной доставки ${formatPrice(FREE_DELIVERY_FROM - subtotal)}` : 'Доставка бесплатная'}</p>
              <Progress
                value={Math.min((subtotal / FREE_DELIVERY_FROM) * 100, 100)}
                aria-label="До бесплатной доставки"
              />
            </CardContent>
          </Card>

          <ul className="flex flex-col gap-3">
            {cart.items.map(({ id, quantity }) => {
              const product = findProduct(id)
              if (!product) return null
              return (
                <li key={id}>
                  <Card className="py-4">
                    <CardContent className="flex flex-col gap-3 px-4 text-sm">
                      <div className="flex items-start gap-3">
                        <div className="w-20 shrink-0 overflow-hidden rounded-lg">
                          <OrnamentArt product={product} decorative />
                        </div>
                        <div className="min-w-0 flex-1">
                          <Link href={`/product/${id}`} className="font-medium hover:underline">
                            {product.name}
                          </Link>
                          <p className="text-muted-foreground">{formatPrice(product.price)} за штуку</p>
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="size-11 md:size-9"
                          aria-label={`Удалить: ${product.name}`}
                          onClick={() => cart.setQuantity(id, 0)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                      <div className="flex items-center justify-between">
                        <Stepper name={product.name} quantity={quantity} onChange={(next) => cart.setQuantity(id, next)} />
                        <span className="text-base font-semibold tabular-nums">{formatPrice(product.price * quantity)}</span>
                      </div>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>Оформление</h2>
            </CardTitle>
            <CardDescription>Демо-версия: заказ не передаётся продавцу и не оплачивается.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={submit} noValidate>
              <FieldGroup>
                {fields.map(({ name, label, autoComplete, type }) => (
                  <Field key={name} data-invalid={Boolean(errors[name])}>
                    <FieldLabel htmlFor={name}>{label}</FieldLabel>
                    <Input
                      id={name}
                      className="h-11 md:h-9"
                      type={type ?? 'text'}
                      autoComplete={autoComplete}
                      value={customer[name]}
                      aria-invalid={Boolean(errors[name])}
                      onChange={(event) => setCustomer({ ...customer, [name]: event.target.value })}
                    />
                    {errors[name] && <FieldError>{errors[name]}</FieldError>}
                  </Field>
                ))}
                <Field>
                  <FieldLabel htmlFor="comment">Комментарий к заказу</FieldLabel>
                  <Textarea
                    id="comment"
                    value={customer.comment}
                    onChange={(event) => setCustomer({ ...customer, comment: event.target.value })}
                  />
                </Field>

                <Separator />
                <dl className="grid grid-cols-[1fr_auto] gap-x-4 gap-y-1">
                  <dt className="text-muted-foreground">Товары</dt>
                  <dd className="text-right">{formatPrice(subtotal)}</dd>
                  <dt className="text-muted-foreground">Доставка</dt>
                  <dd className="text-right">{delivery ? formatPrice(delivery) : 'Бесплатно'}</dd>
                  <dt className="mt-2 text-lg font-semibold">Итого</dt>
                  <dd className="mt-2 text-right text-lg font-semibold tabular-nums">{formatPrice(total)}</dd>
                </dl>

                {failure && (
                  <Alert variant="destructive">
                    <AlertDescription>{failure}</AlertDescription>
                  </Alert>
                )}
                <Button type="submit" className="h-11 md:h-9" disabled={sending}>
                  {sending && <Spinner />}
                  Оформить заказ
                </Button>
              </FieldGroup>
            </form>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
