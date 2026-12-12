import Badge from '@mui/material/Badge'
import Box from '@mui/material/Box'
import Card from '@mui/material/Card'
import CardActionArea from '@mui/material/CardActionArea'
import CardActions from '@mui/material/CardActions'
import CardContent from '@mui/material/CardContent'
import Chip from '@mui/material/Chip'
import IconButton from '@mui/material/IconButton'
import Typography from '@mui/material/Typography'
import AddCartIcon from '@mui/icons-material/AddShoppingCart'
import type { Product } from '../../shared/catalog.ts'
import { formatPrice } from '../format.ts'
import { OrnamentArt } from './OrnamentArt.tsx'

interface Props {
  product: Product
  quantity: number
  onAdd: (id: string) => void
}

export function ProductCard({ product, quantity, onAdd }: Props) {
  return (
    <Card sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <CardActionArea href={`/product/${product.id}`} sx={{ flexGrow: 1, display: 'flex', flexDirection: 'column', alignItems: 'stretch', justifyContent: 'flex-start' }}>
        <Box sx={{ position: 'relative' }}>
          <OrnamentArt product={product} decorative />
          {product.badge && (
            <Chip
              label={product.badge}
              size="small"
              color={product.badge === 'Хит' ? 'primary' : 'secondary'}
              sx={{ position: 'absolute', top: 8, left: 8 }}
            />
          )}
        </Box>
        <CardContent sx={{ p: 1.5, pb: 0 }}>
          <Typography variant="subtitle1" component="h3" sx={{ fontWeight: 600, lineHeight: 1.3 }}>
            {product.name}
          </Typography>
          <Typography variant="body2" sx={{ color: 'text.secondary' }}>
            {product.size}
          </Typography>
        </CardContent>
      </CardActionArea>
      <CardActions sx={{ justifyContent: 'space-between', pl: 1.5 }}>
        <Typography sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatPrice(product.price)}</Typography>
        <IconButton
          color="primary"
          aria-label={`Добавить в корзину: ${product.name}${quantity ? ` (уже ${quantity})` : ''}`}
          onClick={() => onAdd(product.id)}
        >
          <Badge badgeContent={quantity} color="secondary">
            <AddCartIcon />
          </Badge>
        </IconButton>
      </CardActions>
    </Card>
  )
}
