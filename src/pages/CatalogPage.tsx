import { Search } from 'lucide-react'
import { buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { categories, findProduct, products, type Category } from '../../shared/catalog.ts'
import { FREE_DELIVERY_FROM } from '../../shared/order.ts'
import type { Cart } from '../cart.ts'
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
    <div className="flex flex-col gap-8">
      <Card className="flex-col items-center gap-4 p-6 md:flex-row-reverse md:p-12">
        <div aria-hidden="true" className="flex w-full justify-center md:w-1/2 *:w-1/3 *:max-w-44">
          {heroProducts.map((product) => (
            <div key={product.id} className="*:bg-none!">
              <OrnamentArt product={product} decorative />
            </div>
          ))}
        </div>
        <div className="flex flex-1 flex-col items-start gap-4">
          <h1 className="text-3xl font-bold tracking-tight text-balance md:text-5xl">
            Ёлка, на которую хочется смотреть
          </h1>
          <p className="text-base text-muted-foreground">
            Шары, фигурки и гирлянды. Бесплатная доставка от {formatPrice(FREE_DELIVERY_FROM)}.
          </p>
          <a href="#catalog" className={buttonVariants({ className: 'h-11 px-6' })}>
            Выбрать игрушки
          </a>
        </div>
      </Card>

      <section id="catalog" className="flex scroll-mt-20 flex-col gap-4" aria-labelledby="catalog-title">
        <h2 id="catalog-title" className="text-2xl font-bold tracking-tight">
          Каталог <span className="text-base font-normal text-muted-foreground">{visible.length}</span>
        </h2>

        <div className="flex flex-col gap-3 sm:flex-row">
          <InputGroup className="h-11 sm:flex-1">
            <InputGroupInput
              type="search"
              placeholder="Найти игрушку"
              aria-label="Поиск по названию"
              value={query}
              onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
            />
            <InputGroupAddon>
              <Search />
            </InputGroupAddon>
          </InputGroup>
          <NativeSelect
            aria-label="Сортировка"
            className="w-full sm:w-56 *:[select]:h-11"
            value={sort}
            onChange={(event) => onFiltersChange({ ...filters, sort: event.target.value as Sort })}
          >
            <NativeSelectOption value="popular">Сначала популярные</NativeSelectOption>
            <NativeSelectOption value="cheap">Сначала дешевле</NativeSelectOption>
            <NativeSelectOption value="expensive">Сначала дороже</NativeSelectOption>
          </NativeSelect>
        </div>

        <ToggleGroup
          variant="outline"
          aria-label="Категория"
          className="w-full overflow-x-auto py-1 [scrollbar-width:none] md:flex-wrap [&::-webkit-scrollbar]:hidden"
          value={[category]}
          onValueChange={(value) => {
            // Повторное нажатие на выбранную категорию не снимает выбор.
            const next = value[0] as Filters['category'] | undefined
            if (next) onFiltersChange({ ...filters, category: next })
          }}
        >
          {(['Все', ...categories] as const).map((name) => (
            <ToggleGroupItem
              key={name}
              value={name}
              className="h-10 rounded-full px-4 aria-pressed:border-primary aria-pressed:bg-primary aria-pressed:text-primary-foreground"
            >
              {name}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>

        {visible.length ? (
          <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
            {visible.map((product) => (
              <li key={product.id} className="min-w-0">
                <ProductCard
                  product={product}
                  quantity={cart.items.find((item) => item.id === product.id)?.quantity ?? 0}
                  onAdd={cart.add}
                />
              </li>
            ))}
          </ul>
        ) : (
          <p className="py-12 text-center text-muted-foreground">
            Ничего не нашлось. Попробуйте другое название или категорию.
          </p>
        )}
      </section>
    </div>
  )
}
