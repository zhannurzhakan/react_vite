import { useEffect, useState } from 'react'
import Box from '@mui/material/Box'
import Container from '@mui/material/Container'
import Typography from '@mui/material/Typography'
import CheckCircleIcon from '@mui/icons-material/CheckCircleOutlined'
import SearchOffIcon from '@mui/icons-material/SearchOff'
import { findProduct } from '../shared/catalog.ts'
import type { OrderResponse } from '../shared/order.ts'
import { useCart } from './cart.ts'
import { EmptyState } from './components/EmptyState.tsx'
import { Header } from './components/Header.tsx'
import { formatPrice } from './format.ts'
import { CartPage } from './pages/CartPage.tsx'
import { CatalogPage, type Filters } from './pages/CatalogPage.tsx'
import { ProductPage } from './pages/ProductPage.tsx'
import { navigate, usePath } from './router.ts'

const SHOP_NAME = 'Ёлкина лавка'

function App() {
  const path = usePath()
  const cart = useCart()
  const [filters, setFilters] = useState<Filters>({ category: 'Все', query: '', sort: 'popular' })
  const [order, setOrder] = useState<OrderResponse | null>(null)
  const product = path.startsWith('/product/') ? findProduct(path.slice('/product/'.length)) : undefined

  const title = product?.name ?? (path === '/cart' ? 'Корзина' : null)
  useEffect(() => {
    document.title = title ? `${title} — ${SHOP_NAME}` : `${SHOP_NAME} — новогодние игрушки`
  }, [title])

  function handleOrdered(placed: OrderResponse) {
    setOrder(placed)
    cart.clear()
    navigate('/success')
  }

  function page() {
    if (path === '/') {
      return <CatalogPage cart={cart} filters={filters} onFiltersChange={setFilters} />
    }
    if (product) return <ProductPage product={product} cart={cart} />
    if (path === '/cart') return <CartPage cart={cart} onOrdered={handleOrdered} />
    if (path === '/success' && order) {
      return (
        <EmptyState
          icon={<CheckCircleIcon color="secondary" sx={{ fontSize: 80 }} />}
          title={`Заказ ${order.orderNumber} принят`}
          action="Вернуться в каталог"
        >
          <Typography>Сумма заказа: {formatPrice(order.total)}.</Typography>
          <Typography sx={{ color: 'text.secondary' }}>
            Это демо-версия: заказ никуда не отправлен, оплата не нужна.
          </Typography>
        </EmptyState>
      )
    }
    return (
      <EmptyState
        icon={<SearchOffIcon sx={{ fontSize: 64, color: 'text.disabled' }} />}
        title="Страница не найдена"
        action="В каталог"
      />
    )
  }

  return (
    <Box sx={{ minHeight: '100svh', display: 'flex', flexDirection: 'column' }}>
      <Header shopName={SHOP_NAME} count={cart.count} />
      <Container component="main" maxWidth="lg" sx={{ flex: 1, py: { xs: 2, md: 3 } }}>
        {page()}
      </Container>
      {/* На странице товара внизу телефона закреплена панель покупки: оставляем под неё место. */}
      <Box
        component="footer"
        sx={{ borderTop: 1, borderColor: 'divider', py: 3, pb: product ? { xs: 12, md: 3 } : 3 }}
      >
        <Container maxWidth="lg">
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {SHOP_NAME} · демонстрационный магазин новогодних игрушек
          </Typography>
        </Container>
      </Box>
    </Box>
  )
}

export default App
