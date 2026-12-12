import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Chip from '@mui/material/Chip'
import Grid from '@mui/material/Grid'
import InputAdornment from '@mui/material/InputAdornment'
import MenuItem from '@mui/material/MenuItem'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import TextField from '@mui/material/TextField'
import Typography from '@mui/material/Typography'
import SearchIcon from '@mui/icons-material/Search'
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
    <Stack spacing={3}>
      <Paper
        component="section"
        sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row-reverse' }, alignItems: 'center', gap: 2, p: { xs: 2.5, md: 5 } }}
      >
        <Box aria-hidden="true" sx={{ display: 'flex', justifyContent: 'center', width: { xs: '100%', md: '50%' }, '& .ornament': { width: '32%', maxWidth: 180, background: 'none' } }}>
          {heroProducts.map((product) => (
            <OrnamentArt key={product.id} product={product} decorative />
          ))}
        </Box>
        <Stack spacing={2} sx={{ flex: 1, alignItems: 'flex-start' }}>
          <Typography component="h1" variant="h3" sx={{ fontSize: { xs: '2rem', md: '3rem' } }}>
            Ёлка, на которую хочется смотреть
          </Typography>
          <Typography sx={{ color: 'text.secondary' }}>
            Шары, фигурки и гирлянды. Бесплатная доставка от {formatPrice(FREE_DELIVERY_FROM)}.
          </Typography>
          <Button href="#catalog" variant="contained" size="large">
            Выбрать игрушки
          </Button>
        </Stack>
      </Paper>

      <Stack component="section" id="catalog" spacing={2} sx={{ scrollMarginTop: 72 }}>
        <Typography component="h2" variant="h5">
          Каталог ({visible.length})
        </Typography>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          <TextField
            type="search"
            label="Поиск по названию"
            value={query}
            onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
            fullWidth
            slotProps={{
              input: {
                startAdornment: (
                  <InputAdornment position="start">
                    <SearchIcon />
                  </InputAdornment>
                ),
              },
            }}
          />
          <TextField
            select
            label="Сортировка"
            value={sort}
            onChange={(event) => onFiltersChange({ ...filters, sort: event.target.value as Sort })}
            sx={{ minWidth: { sm: 220 } }}
          >
            <MenuItem value="popular">Сначала популярные</MenuItem>
            <MenuItem value="cheap">Сначала дешевле</MenuItem>
            <MenuItem value="expensive">Сначала дороже</MenuItem>
          </TextField>
        </Stack>

        <Box
          role="group"
          aria-label="Категория"
          sx={{
            display: 'flex',
            gap: 1,
            overflowX: 'auto',
            py: 0.5,
            flexWrap: { md: 'wrap' },
            scrollbarWidth: 'none',
            '&::-webkit-scrollbar': { display: 'none' },
          }}
        >
          {(['Все', ...categories] as const).map((name) => (
            <Chip
              key={name}
              label={name}
              color={category === name ? 'primary' : 'default'}
              variant={category === name ? 'filled' : 'outlined'}
              aria-pressed={category === name}
              onClick={() => onFiltersChange({ ...filters, category: name })}
              sx={{ flexShrink: 0, height: 40, borderRadius: 5 }}
            />
          ))}
        </Box>

        {visible.length ? (
          <Grid container spacing={{ xs: 1.5, sm: 2 }} component="ul" sx={{ listStyle: 'none', m: 0, p: 0 }}>
            {visible.map((product) => (
              <Grid key={product.id} size={{ xs: 6, sm: 4, md: 3 }} component="li">
                <ProductCard
                  product={product}
                  quantity={cart.items.find((item) => item.id === product.id)?.quantity ?? 0}
                  onAdd={cart.add}
                />
              </Grid>
            ))}
          </Grid>
        ) : (
          <Typography sx={{ color: 'text.secondary', textAlign: 'center', py: 6 }}>
            Ничего не нашлось. Попробуйте другое название или категорию.
          </Typography>
        )}
      </Stack>
    </Stack>
  )
}
