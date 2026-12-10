import { useEffect, useState } from 'react'
import { findProduct } from '../shared/catalog.ts'
import type { OrderResponse } from '../shared/order.ts'
import { useCart } from './cart.ts'
import { Header } from './components/Header.tsx'
import { CheckIcon } from './components/Icons.tsx'
import { Link } from './components/Link.tsx'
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
        <div className="empty">
          <span className="success-mark">
            <CheckIcon />
          </span>
          <h1>Заказ {order.orderNumber} принят</h1>
          <p>Сумма заказа: {formatPrice(order.total)}.</p>
          <p className="muted">Это демо-версия: заказ никуда не отправлен, оплата не нужна.</p>
          <Link href="/" className="button">
            Вернуться в каталог
          </Link>
        </div>
      )
    }
    return (
      <div className="empty">
        <h1>Страница не найдена</h1>
        <Link href="/" className="button">
          В каталог
        </Link>
      </div>
    )
  }

  return (
    <div className={product ? 'shell shell-product' : 'shell'}>
      <Header shopName={SHOP_NAME} count={cart.count} />
      <main className="wrap">{page()}</main>
      <footer className="footer">
        <div className="wrap">{SHOP_NAME} · демонстрационный магазин новогодних игрушек</div>
      </footer>
    </div>
  )
}

export default App
