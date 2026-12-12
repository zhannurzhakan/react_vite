import { Moon, ShoppingBag, Sun, TreePine } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button, buttonVariants } from '@/components/ui/button'
import { useTheme } from '../theme.ts'
import { Link } from './Link.tsx'

export function Header({ shopName, count }: { shopName: string; count: number }) {
  const { theme, toggle } = useTheme()

  return (
    <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
        <Link href="/" className="mr-auto flex items-center gap-2 text-lg font-semibold tracking-tight">
          <TreePine className="size-5" aria-hidden="true" />
          {shopName}
        </Link>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:size-9"
          onClick={toggle}
          aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
        >
          {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </Button>
        <Link
          href="/cart"
          className={buttonVariants({ variant: 'outline', size: 'icon', className: 'relative size-11 md:size-9' })}
          aria-label={`Корзина, товаров: ${count}`}
        >
          <ShoppingBag className="size-5" />
          {count > 0 && <Badge className="absolute -top-1.5 -right-1.5 min-w-5 px-1.5">{count}</Badge>}
        </Link>
      </div>
    </header>
  )
}
