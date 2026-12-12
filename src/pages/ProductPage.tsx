import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Card from '@mui/material/Card'
import Grid from '@mui/material/Grid'
import Paper from '@mui/material/Paper'
import Stack from '@mui/material/Stack'
import Table from '@mui/material/Table'
import TableBody from '@mui/material/TableBody'
import TableCell from '@mui/material/TableCell'
import TableRow from '@mui/material/TableRow'
import Typography from '@mui/material/Typography'
import ArrowBackIcon from '@mui/icons-material/ArrowBack'
import AddCartIcon from '@mui/icons-material/AddShoppingCart'
import CartIcon from '@mui/icons-material/ShoppingCartOutlined'
import type { Product } from '../../shared/catalog.ts'
import type { Cart } from '../cart.ts'
import { OrnamentArt } from '../components/OrnamentArt.tsx'
import { Stepper } from '../components/Stepper.tsx'
import { formatPrice } from '../format.ts'

export function ProductPage({ product, cart }: { product: Product; cart: Cart }) {
  const quantity = cart.items.find((item) => item.id === product.id)?.quantity ?? 0

  return (
    <Stack spacing={2} sx={{ alignItems: 'flex-start' }}>
      <Button href="/" color="inherit" startIcon={<ArrowBackIcon />}>
        Каталог
      </Button>
      <Grid container spacing={{ xs: 2, md: 5 }} component="article" sx={{ width: '100%' }}>
        <Grid size={{ xs: 12, md: 6 }}>
          <Card>
            <OrnamentArt product={product} />
          </Card>
        </Grid>
        <Grid size={{ xs: 12, md: 6 }}>
          <Stack spacing={2}>
            <Box>
              <Typography variant="overline" sx={{ color: 'text.secondary' }}>
                {product.category}
              </Typography>
              <Typography component="h1" variant="h4">
                {product.name}
              </Typography>
            </Box>
            <Typography sx={{ color: 'text.secondary' }}>{product.description}</Typography>
            <Table size="small">
              <TableBody>
                {[
                  ['Материал', product.material],
                  ['Размер', product.size],
                ].map(([label, value]) => (
                  <TableRow key={label}>
                    <TableCell component="th" scope="row" sx={{ color: 'text.secondary', pl: 0 }}>
                      {label}
                    </TableCell>
                    <TableCell align="right" sx={{ pr: 0 }}>
                      {value}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>

            {/* На телефоне панель покупки закреплена внизу экрана. */}
            <Paper
              square
              elevation={0}
              sx={(theme) => ({
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 2,
                position: 'fixed',
                inset: 'auto 0 0',
                zIndex: theme.zIndex.appBar,
                p: 1.5,
                pb: 'calc(12px + env(safe-area-inset-bottom))',
                borderTop: `1px solid ${theme.vars!.palette.divider}`,
                [theme.breakpoints.up('md')]: {
                  position: 'static',
                  justifyContent: 'flex-start',
                  gap: 3,
                  p: 0,
                  border: 0,
                  background: 'none',
                  boxShadow: 'none',
                },
              })}
            >
              <Typography variant="h5" component="p" sx={{ whiteSpace: 'nowrap' }}>
                {formatPrice(product.price)}
              </Typography>
              {quantity ? (
                <Stack direction="row" spacing={1}>
                  <Stepper name={product.name} quantity={quantity} onChange={(next) => cart.setQuantity(product.id, next)} />
                  {/* На узком экране только значок, чтобы панель помещалась в одну строку. */}
                  <Button href="/cart" variant="contained" aria-label="Перейти в корзину" sx={{ minWidth: 48, whiteSpace: 'nowrap' }}>
                    <CartIcon />
                    <Box component="span" sx={{ display: { xs: 'none', sm: 'inline' }, ml: 1 }}>
                      В корзину
                    </Box>
                  </Button>
                </Stack>
              ) : (
                <Button variant="contained" size="large" startIcon={<AddCartIcon />} onClick={() => cart.add(product.id)}>
                  В корзину
                </Button>
              )}
            </Paper>
          </Stack>
        </Grid>
      </Grid>
    </Stack>
  )
}
