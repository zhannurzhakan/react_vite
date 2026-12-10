import { categories, findProduct, products, type Category } from '../../shared/catalog.ts'
import { FREE_DELIVERY_FROM } from '../../shared/order.ts'
import type { Cart } from '../cart.ts'
import { SearchIcon } from '../components/Icons.tsx'
import { OrnamentArt } from '../components/OrnamentArt.tsx'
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

const heroProducts = ['forest-stripes', 'ruby-ball', 'first-snow'].flatMap((id) => findProduct(id) ?? [])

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
        <div className="hero-art" aria-hidden="true">
          {heroProducts.map((product) => (
            <OrnamentArt key={product.id} product={product} decorative />
          ))}
        </div>
        <div className="hero-text">
          <h1>
            Ёлка, на которую <span className="gradient-text">хочется смотреть</span>
          </h1>
          <p>Шары, фигурки и гирлянды. Бесплатная доставка от {formatPrice(FREE_DELIVERY_FROM)}.</p>
          <a href="#catalog" className="button">
            Выбрать игрушки
          </a>
        </div>
      </section>

      <section id="catalog" className="catalog" aria-labelledby="catalog-title">
        <div className="catalog-head">
          <h2 id="catalog-title">
            Каталог <span className="muted">{visible.length}</span>
          </h2>
          <select
            aria-label="Сортировка"
            value={sort}
            onChange={(event) => onFiltersChange({ ...filters, sort: event.target.value as Sort })}
          >
            <option value="popular">Популярные</option>
            <option value="cheap">Дешевле</option>
            <option value="expensive">Дороже</option>
          </select>
        </div>

        <div className="toolbar">
          <label className="search">
            <SearchIcon />
            <input
              type="search"
              placeholder="Найти игрушку"
              aria-label="Поиск по названию"
              value={query}
              onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
            />
          </label>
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
          <p className="empty muted">Ничего не нашлось. Попробуйте другое название или категорию.</p>
        )}
      </section>
    </>
  )
}
