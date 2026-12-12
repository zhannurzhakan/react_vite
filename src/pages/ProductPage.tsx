import { ArrowLeft, ShoppingBag } from 'lucide-react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableRow } from '@/components/ui/table'
import type { Product } from '../../shared/catalog.ts'
import type { Cart } from '../cart.ts'
import { Link } from '../components/Link.tsx'
import { OrnamentArt } from '../components/OrnamentArt.tsx'
import { Stepper } from '../components/Stepper.tsx'
import { formatPrice } from '../format.ts'

export function ProductPage({ product, cart }: { product: Product; cart: Cart }) {
  const quantity = cart.items.find((item) => item.id === product.id)?.quantity ?? 0

  return (
    <div className="flex flex-col items-start gap-4">
      <Link href="/" className={buttonVariants({ variant: 'ghost', className: 'h-11 px-3 md:h-9' })}>
        <ArrowLeft /> Каталог
      </Link>
      <article className="grid w-full grid-cols-1 gap-5 md:grid-cols-2 md:gap-10">
        <Card className="overflow-hidden py-0">
          <OrnamentArt product={product} />
        </Card>
        <div className="flex flex-col gap-4">
          <div>
            <p className="text-sm text-muted-foreground">{product.category}</p>
            <h1 className="text-3xl font-semibold tracking-tight text-balance">{product.name}</h1>
          </div>
          <p className="text-base text-muted-foreground">{product.description}</p>
          <Table>
            <TableBody>
              {[
                ['Материал', product.material],
                ['Размер', product.size],
              ].map(([label, value]) => (
                <TableRow key={label}>
                  <TableHead scope="row" className="pl-0 text-muted-foreground">
                    {label}
                  </TableHead>
                  <TableCell className="pr-0 text-right">{value}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>

          {/* На телефоне панель покупки закреплена внизу экрана. */}
          <div className="fixed inset-x-0 bottom-0 z-20 flex items-center justify-between gap-3 border-t bg-background px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] md:static md:justify-start md:gap-6 md:border-0 md:p-0">
            <span className="text-2xl font-semibold whitespace-nowrap tabular-nums">{formatPrice(product.price)}</span>
            {quantity ? (
              <div className="flex gap-2">
                <Stepper name={product.name} quantity={quantity} onChange={(next) => cart.setQuantity(product.id, next)} />
                {/* На узком экране только значок, чтобы панель помещалась в одну строку. */}
                <Link href="/cart" aria-label="Перейти в корзину" className={buttonVariants({ className: 'h-11 min-w-11 md:h-9 md:min-w-9' })}>
                  <ShoppingBag />
                  <span className="hidden sm:inline">В корзину</span>
                </Link>
              </div>
            ) : (
              <Button className="h-11 md:h-9" onClick={() => cart.add(product.id)}>
                <ShoppingBag />
                В корзину
              </Button>
            )}
          </div>
        </div>
      </article>
    </div>
  )
}
