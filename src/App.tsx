import { useEffect, useState } from 'react'
import { CircleCheck, SearchX } from 'lucide-react'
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
        <EmptyState icon={<CircleCheck />} title={`Заказ ${order.orderNumber} принят`} action="Вернуться в каталог">
          Сумма заказа: {formatPrice(order.total)}.
          <br />
          Это демо-версия: заказ никуда не отправлен, оплата не нужна.
        </EmptyState>
      )
    }
    return <EmptyState icon={<SearchX />} title="Страница не найдена" action="В каталог" />
  }

  return (
    <div className="flex min-h-svh flex-col">
      <Header shopName={SHOP_NAME} count={cart.count} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-4 md:py-6">{page()}</main>
      {/* На странице товара внизу телефона закреплена панель покупки: оставляем под неё место. */}
      <footer className={product ? 'border-t pt-6 pb-24 md:pb-6' : 'border-t py-6'}>
        <p className="mx-auto max-w-6xl px-4 text-sm text-muted-foreground">
          {SHOP_NAME} · демонстрационный магазин новогодних игрушек
        </p>
      </footer>
    </div>
  )
}

export default App
