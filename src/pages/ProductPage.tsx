import type { Product } from '../../shared/catalog.ts'
import type { Cart } from '../cart.ts'
import { ArrowLeftIcon } from '../components/Icons.tsx'
import { Link } from '../components/Link.tsx'
import { OrnamentArt } from '../components/OrnamentArt.tsx'
import { Stepper } from '../components/Stepper.tsx'
import { formatPrice } from '../format.ts'

export function ProductPage({ product, cart }: { product: Product; cart: Cart }) {
  const quantity = cart.items.find((item) => item.id === product.id)?.quantity ?? 0

  return (
    <>
      <Link href="/" className="back">
        <ArrowLeftIcon /> Каталог
      </Link>
      <article className="product">
        <div className="product-picture">
          <OrnamentArt product={product} />
          {product.badge && <span className="badge">{product.badge}</span>}
        </div>
        <div className="product-info">
          <p className="muted">{product.category}</p>
          <h1>{product.name}</h1>
          <p className="product-description">{product.description}</p>
          <dl className="specs">
            <div>
              <dt>Материал</dt>
              <dd>{product.material}</dd>
            </div>
            <div>
              <dt>Размер</dt>
              <dd>{product.size}</dd>
            </div>
          </dl>
          <div className="buy-bar">
            <span className="price price-large">{formatPrice(product.price)}</span>
            {quantity ? (
              <div className="buy-actions">
                <Stepper
                  name={product.name}
                  quantity={quantity}
                  onChange={(next) => cart.setQuantity(product.id, next)}
                />
                <Link href="/cart" className="button">
                  В корзину
                </Link>
              </div>
            ) : (
              <button type="button" className="button" onClick={() => cart.add(product.id)}>
                Добавить в корзину
              </button>
            )}
          </div>
        </div>
      </article>
    </>
  )
}
