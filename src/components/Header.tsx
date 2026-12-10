import { useTheme } from '../theme.ts'
import { BagIcon, MoonIcon, SunIcon } from './Icons.tsx'
import { Link } from './Link.tsx'

export function Header({ shopName, count }: { shopName: string; count: number }) {
  const { theme, toggle } = useTheme()

  return (
    <header className="header">
      <div className="wrap header-row">
        <Link href="/" className="logo">
          <span className="logo-mark" aria-hidden="true" />
          {shopName}
        </Link>
        <button
          type="button"
          className="icon-button"
          onClick={toggle}
          aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
        <Link href="/cart" className="icon-button" aria-label={`Корзина, товаров: ${count}`}>
          <BagIcon />
          {count > 0 && <span className="count">{count}</span>}
        </Link>
      </div>
    </header>
  )
}
