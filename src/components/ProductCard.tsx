import type { Product } from '../../shared/catalog.ts'
import { formatPrice } from '../format.ts'
import { Link } from './Link.tsx'
import { OrnamentArt } from './OrnamentArt.tsx'

interface Props {
  product: Product
  quantity: number
  onAdd: (id: string) => void
}

export function ProductCard({ product, quantity, onAdd }: Props) {
  const href = `/product/${product.id}`

  return (
    <li className="card">
      <Link href={href} className="card-picture" tabIndex={-1} aria-hidden="true">
        <OrnamentArt product={product} />
        {product.badge && <span className="badge">{product.badge}</span>}
      </Link>
      <div className="card-body">
        <h3>
          <Link href={href}>{product.name}</Link>
        </h3>
        <p className="muted">
          {product.material} · {product.size}
        </p>
        <div className="card-footer">
          <span className="price">{formatPrice(product.price)}</span>
          <button type="button" className="button" onClick={() => onAdd(product.id)}>
            {quantity ? `В корзине: ${quantity}` : 'В корзину'}
          </button>
        </div>
      </div>
    </li>
  )
}
