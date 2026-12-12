import { useEffect, useState } from 'react'

export type Theme = 'light' | 'dark'

// Тот же ключ и те же цвета использует скрипт в index.html.
const STORAGE_KEY = 'theme'
const BROWSER_COLORS: Record<Theme, string> = { light: '#ffffff', dark: '#0a0a0a' }

function savedTheme(): Theme | null {
  try {
    const value = localStorage.getItem(STORAGE_KEY)
    return value === 'light' || value === 'dark' ? value : null
  } catch {
    return null
  }
}

export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() =>
    document.documentElement.classList.contains('dark') ? 'dark' : 'light',
  )

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark')
    document.documentElement.style.colorScheme = theme
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BROWSER_COLORS[theme])
  }, [theme])

  // Пока покупатель не выбрал тему сам, следуем за настройкой устройства.
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const follow = () => {
      if (!savedTheme()) setTheme(media.matches ? 'dark' : 'light')
    }
    media.addEventListener('change', follow)
    return () => media.removeEventListener('change', follow)
  }, [])

  function toggle() {
    const next: Theme = theme === 'dark' ? 'light' : 'dark'
    try {
      localStorage.setItem(STORAGE_KEY, next)
    } catch {
      // Без хранилища выбор действует до перезагрузки.
    }
    setTheme(next)
  }

  return { theme, toggle }
}
