import { categories, products, type Category } from '../../shared/catalog.ts'
import { FREE_DELIVERY_FROM } from '../../shared/order.ts'
import type { Cart } from '../cart.ts'
import { ProductCard } from '../components/ProductCard.tsx'
import { formatPrice } from '../format.ts'

export type Sort = 'popular' | 'cheap' | 'expensive'

export interface Filters {
  category: Category | 'Все'
  query: string
  sort: Sort
}

interface Props {
  cart: Cart
  filters: Filters
  onFiltersChange: (filters: Filters) => void
}

const normalize = (text: string) => text.toLowerCase().replaceAll('ё', 'е').trim()

export function CatalogPage({ cart, filters, onFiltersChange }: Props) {
  const { category, query, sort } = filters
  const visible = products
    .filter((product) => category === 'Все' || product.category === category)
    .filter((product) => normalize(product.name).includes(normalize(query)))
    .sort((a, b) => {
      if (sort === 'cheap') return a.price - b.price
      if (sort === 'expensive') return b.price - a.price
      return Number(b.badge === 'Хит') - Number(a.badge === 'Хит')
    })

  return (
    <>
      <section className="hero">
        <h1>Игрушки, с которых начинается Новый год</h1>
        <p>
          Шары, фигурки и гирлянды для вашей ёлки. Доставка бесплатно при заказе от{' '}
          {formatPrice(FREE_DELIVERY_FROM)}.
        </p>
      </section>

      <div className="toolbar">
        <div className="chips" role="group" aria-label="Категория">
          {(['Все', ...categories] as const).map((name) => (
            <button
              key={name}
              type="button"
              className="chip"
              aria-pressed={category === name}
              onClick={() => onFiltersChange({ ...filters, category: name })}
            >
              {name}
            </button>
          ))}
        </div>
        <input
          type="search"
          placeholder="Поиск по названию"
          aria-label="Поиск по названию"
          value={query}
          onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
        />
        <select
          aria-label="Сортировка"
          value={sort}
          onChange={(event) => onFiltersChange({ ...filters, sort: event.target.value as Sort })}
        >
          <option value="popular">Сначала популярные</option>
          <option value="cheap">Сначала дешевле</option>
          <option value="expensive">Сначала дороже</option>
        </select>
      </div>

      {visible.length ? (
        <ul className="grid">
          {visible.map((product) => (
            <ProductCard
              key={product.id}
              product={product}
              quantity={cart.items.find((item) => item.id === product.id)?.quantity ?? 0}
              onAdd={cart.add}
            />
          ))}
        </ul>
      ) : (
        <p className="empty">Ничего не нашлось. Попробуйте другое название или категорию.</p>
      )}
    </>
  )
}
