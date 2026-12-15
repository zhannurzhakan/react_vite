import { ChartColumn, Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '../theme.ts'

export function Header() {
  const { theme, toggle } = useTheme()

  return (
    <header className="sticky top-0 z-20 border-b bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-2 px-4">
        <div className="mr-auto flex items-center gap-2 text-lg font-semibold tracking-tight">
          <ChartColumn className="size-5" aria-hidden="true" />
          SAMGAU · HR-аналитика
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 md:size-9"
          onClick={toggle}
          aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
        >
          {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </Button>
      </div>
    </header>
  )
}
