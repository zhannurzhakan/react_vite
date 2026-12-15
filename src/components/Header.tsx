import { Moon, Sun } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { useTheme } from '../theme.ts'
import { Logo } from './Logo.tsx'

export function Header() {
  const { theme, toggle } = useTheme()

  return (
    <header className="sticky top-0 z-20 border-b-2 border-brand bg-header text-header-foreground">
      <div className="mx-auto flex h-14 max-w-6xl items-center gap-3 px-4">
        <a href="/" className="mr-auto flex items-center gap-2.5 rounded-md outline-offset-4 focus-visible:outline-2 focus-visible:outline-white" aria-label="SAMGAU · HR-аналитика, на главную">
          <Logo className="size-8" />
          <span className="text-lg font-semibold tracking-[0.12em]">SAMGAU</span>
          <span className="hidden border-l border-white/30 pl-2.5 text-sm text-white/80 sm:inline">HR-аналитика</span>
        </a>
        <Button
          variant="ghost"
          size="icon"
          className="size-11 text-header-foreground hover:bg-white/10 hover:text-header-foreground md:size-9"
          onClick={toggle}
          aria-label={theme === 'dark' ? 'Включить светлую тему' : 'Включить тёмную тему'}
        >
          {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </Button>
      </div>
    </header>
  )
}
