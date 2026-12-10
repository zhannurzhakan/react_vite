import type { Product } from '../../shared/catalog.ts'
import { formatPrice } from '../format.ts'
import { PlusIcon } from './Icons.tsx'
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
        <OrnamentArt product={product} decorative />
        {product.badge && <span className="badge">{product.badge}</span>}
      </Link>
      <div className="card-body">
        <h3>
          <Link href={href}>{product.name}</Link>
        </h3>
        <p className="muted">{product.size}</p>
        <div className="card-footer">
          <span className="price">{formatPrice(product.price)}</span>
          <button
            type="button"
            className={quantity ? 'add add-active' : 'add'}
            aria-label={`Добавить в корзину: ${product.name}${quantity ? ` (уже ${quantity})` : ''}`}
            onClick={() => onAdd(product.id)}
          >
            {quantity || <PlusIcon />}
          </button>
        </div>
      </div>
    </li>
  )
}
