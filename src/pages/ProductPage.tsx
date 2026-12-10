import type { Product } from '../../shared/catalog.ts'
import type { Cart } from '../cart.ts'
import { Link } from '../components/Link.tsx'
import { OrnamentArt } from '../components/OrnamentArt.tsx'
import { formatPrice } from '../format.ts'

export function ProductPage({ product, cart }: { product: Product; cart: Cart }) {
  const quantity = cart.items.find((item) => item.id === product.id)?.quantity ?? 0

  return (
    <>
      <p className="back">
        <Link href="/">← Все игрушки</Link>
      </p>
      <article className="product">
        <OrnamentArt product={product} />
        <div>
          <p className="muted">{product.category}</p>
          <h1>{product.name}</h1>
          <p>{product.description}</p>
          <dl>
            <dt>Материал</dt>
            <dd>{product.material}</dd>
            <dt>Размер</dt>
            <dd>{product.size}</dd>
          </dl>
          <p className="price price-large">{formatPrice(product.price)}</p>
          <div className="actions">
            <button type="button" className="button" onClick={() => cart.add(product.id)}>
              {quantity ? `Добавить ещё (в корзине ${quantity})` : 'В корзину'}
            </button>
            {quantity > 0 && (
              <Link href="/cart" className="button button-secondary">
                Перейти в корзину
              </Link>
            )}
          </div>
        </div>
      </article>
    </>
  )
}
