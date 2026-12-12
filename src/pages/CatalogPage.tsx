import { Search } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { buttonVariants } from '@/components/ui/button'
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/components/ui/input-group'
import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { categories, products, type Category } from '../../shared/catalog.ts'
import { FREE_DELIVERY_FROM } from '../../shared/order.ts'
import type { Cart } from '../cart.ts'
import { Link } from '../components/Link.tsx'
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
    <div className="flex flex-col gap-8">
      {/* Первый экран в духе shadcn: метка, крупный заголовок по центру и две кнопки. */}
      <section className="flex flex-col items-center gap-4 py-8 text-center md:py-16">
        <Badge variant="outline">Бесплатная доставка от {formatPrice(FREE_DELIVERY_FROM)}</Badge>
        <h1 className="max-w-2xl text-4xl font-semibold tracking-tight text-balance md:text-6xl">
          Ёлка, на которую хочется смотреть
        </h1>
        <p className="max-w-xl text-base text-balance text-muted-foreground md:text-lg">
          Шары, фигурки и гирлянды для вашей ёлки.
        </p>
        <div className="flex flex-wrap justify-center gap-2">
          <a href="#catalog" className={buttonVariants({ className: 'h-11 md:h-9' })}>
            Выбрать игрушки
          </a>
          <Link href="/cart" className={buttonVariants({ variant: 'outline', className: 'h-11 md:h-9' })}>
            Корзина
          </Link>
        </div>
      </section>

      <section id="catalog" className="flex scroll-mt-20 flex-col gap-4" aria-labelledby="catalog-title">
        <h2 id="catalog-title" className="text-2xl font-semibold tracking-tight">
          Каталог <span className="text-base font-normal text-muted-foreground">{visible.length}</span>
        </h2>

        <div className="flex flex-col gap-3 sm:flex-row">
          <InputGroup className="h-11 sm:flex-1 md:h-9">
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
          <div className="*:w-full sm:w-56">
          <NativeSelect
            aria-label="Сортировка"
            className="h-11 md:h-9"
            value={sort}
            onChange={(event) => onFiltersChange({ ...filters, sort: event.target.value as Sort })}
          >
            <NativeSelectOption value="popular">Сначала популярные</NativeSelectOption>
            <NativeSelectOption value="cheap">Сначала дешевле</NativeSelectOption>
            <NativeSelectOption value="expensive">Сначала дороже</NativeSelectOption>
          </NativeSelect>
          </div>
        </div>

        <ToggleGroup
          type="single"
          variant="outline"
          spacing={2}
          aria-label="Категория"
          className="w-full overflow-x-auto py-1 [scrollbar-width:none] md:flex-wrap [&::-webkit-scrollbar]:hidden"
          value={category}
          onValueChange={(value) => {
            // Повторное нажатие на выбранную категорию не снимает выбор.
            if (value) onFiltersChange({ ...filters, category: value as Filters['category'] })
          }}
        >
          {(['Все', ...categories] as const).map((name) => (
            <ToggleGroupItem
              key={name}
              value={name}
              className="h-11 px-4 data-[state=on]:border-primary data-[state=on]:bg-primary data-[state=on]:text-primary-foreground md:h-9"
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
