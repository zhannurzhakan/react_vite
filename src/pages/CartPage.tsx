import { useState, type SubmitEvent } from 'react'
import Alert from '@mui/material/Alert'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import CardContent from '@mui/material/CardContent'
import Divider from '@mui/material/Divider'
import Grid from '@mui/material/Grid'
import IconButton from '@mui/material/IconButton'
import LinearProgress from '@mui/material/LinearProgress'
import MuiLink from '@mui/material/Link'
import Box from '@mui/material/Box'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import DeleteIcon from '@mui/icons-material/DeleteOutlined'
import CartIcon from '@mui/icons-material/ShoppingCartOutlined'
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
      <EmptyState icon={<CartIcon sx={{ fontSize: 64, color: 'text.disabled' }} />} title="Корзина пока пуста" action="К игрушкам">
        <Typography sx={{ color: 'text.secondary' }}>Самое время выбрать что-нибудь для ёлки.</Typography>
      </EmptyState>
    )
  }

  return (
    <Stack spacing={2}>
      <Typography component="h1" variant="h4">
        Корзина
      </Typography>
      <Grid container spacing={{ xs: 2, md: 3 }} sx={{ alignItems: 'flex-start' }}>
        <Grid size={{ xs: 12, md: 7 }}>
          <Stack spacing={1.5}>
            <Card>
              <CardContent>
                <Typography variant="body2" sx={{ mb: 1 }}>
                  {delivery ? `До бесплатной доставки ${formatPrice(FREE_DELIVERY_FROM - subtotal)}` : 'Доставка бесплатная'}
                </Typography>
                <LinearProgress
                  variant="determinate"
                  color={delivery ? 'primary' : 'secondary'}
                  value={Math.min((subtotal / FREE_DELIVERY_FROM) * 100, 100)}
                  aria-label="До бесплатной доставки"
                />
              </CardContent>
            </Card>

            {cart.items.map(({ id, quantity }) => {
              const product = findProduct(id)
              if (!product) return null
              return (
                <Card key={id} sx={{ p: 1.5 }}>
                  <Stack direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
                    <Box sx={{ width: 80, flexShrink: 0, borderRadius: 1, overflow: 'hidden' }}>
                      <OrnamentArt product={product} decorative />
                    </Box>
                    <Box sx={{ flex: 1, minWidth: 0 }}>
                      <MuiLink component={Link} href={`/product/${id}`} color="inherit" underline="hover" sx={{ fontWeight: 600 }}>
                        {product.name}
                      </MuiLink>
                      <Typography variant="body2" sx={{ color: 'text.secondary' }}>
                        {formatPrice(product.price)} за штуку
                      </Typography>
                    </Box>
                    <IconButton aria-label={`Удалить: ${product.name}`} onClick={() => cart.setQuantity(id, 0)}>
                      <DeleteIcon />
                    </IconButton>
                  </Stack>
                  <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center', mt: 1.5 }}>
                    <Stepper name={product.name} quantity={quantity} onChange={(next) => cart.setQuantity(id, next)} />
                    <Typography sx={{ fontWeight: 700 }}>{formatPrice(product.price * quantity)}</Typography>
                  </Stack>
                </Card>
              )
            })}
          </Stack>
        </Grid>

        <Grid size={{ xs: 12, md: 5 }}>
          <Card component="form" onSubmit={submit} noValidate>
            <CardContent>
              <Stack spacing={2}>
                <Typography component="h2" variant="h6">
                  Оформление
                </Typography>
                <Alert severity="info">Демо-версия: заказ не передаётся продавцу и не оплачивается.</Alert>
                {fields.map(({ name, label, autoComplete, type }) => (
                  <TextField
                    key={name}
                    label={label}
                    type={type ?? 'text'}
                    autoComplete={autoComplete}
                    value={customer[name]}
                    error={Boolean(errors[name])}
                    helperText={errors[name]}
                    onChange={(event) => setCustomer({ ...customer, [name]: event.target.value })}
                  />
                ))}
                <TextField
                  label="Комментарий к заказу"
                  multiline
                  minRows={2}
                  value={customer.comment}
                  onChange={(event) => setCustomer({ ...customer, comment: event.target.value })}
                />

                <Divider />
                <Box>
                  {[
                    ['Товары', formatPrice(subtotal)],
                    ['Доставка', delivery ? formatPrice(delivery) : 'Бесплатно'],
                  ].map(([label, value]) => (
                    <Stack key={label} direction="row" sx={{ justifyContent: 'space-between' }}>
                      <Typography sx={{ color: 'text.secondary' }}>{label}</Typography>
                      <Typography>{value}</Typography>
                    </Stack>
                  ))}
                  <Stack direction="row" sx={{ justifyContent: 'space-between', mt: 1 }}>
                    <Typography variant="h6" component="p">
                      Итого
                    </Typography>
                    <Typography variant="h6" component="p">
                      {formatPrice(total)}
                    </Typography>
                  </Stack>
                </Box>

                {failure && <Alert severity="error">{failure}</Alert>}
                <Button type="submit" variant="contained" size="large" loading={sending} loadingPosition="start">
                  Оформить заказ
                </Button>
              </Stack>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Stack>
  )
}
