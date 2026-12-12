import { Plus } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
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
    <Card className="group h-full gap-0 overflow-hidden py-0">
      <Link href={href} className="relative block overflow-hidden" tabIndex={-1} aria-hidden="true">
        <div className="transition-transform duration-300 group-hover:scale-105">
          <OrnamentArt product={product} decorative />
        </div>
        {product.badge && (
          <Badge variant={product.badge === 'Хит' ? 'default' : 'secondary'} className="absolute top-2 left-2">
            {product.badge}
          </Badge>
        )}
      </Link>
      <CardContent className="flex flex-1 flex-col gap-1 p-3">
        <h3 className="line-clamp-2 leading-snug font-medium">
          <Link href={href}>{product.name}</Link>
        </h3>
        <p className="text-xs text-muted-foreground">{product.size}</p>
        <div className="mt-auto flex items-center justify-between gap-1 pt-2">
          <span className="font-semibold whitespace-nowrap tabular-nums">{formatPrice(product.price)}</span>
          <Button
            variant={quantity ? 'default' : 'outline'}
            size="icon"
            className="size-11 shrink-0 md:size-9"
            aria-label={`Добавить в корзину: ${product.name}${quantity ? ` (уже ${quantity})` : ''}`}
            onClick={() => onAdd(product.id)}
          >
            {quantity || <Plus />}
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}
