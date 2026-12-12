import { createTheme } from '@mui/material/styles'
import { Link } from './components/Link.tsx'

// Ключ и цвета повторяются в скрипте index.html, который ставит тему до отрисовки.
export const MODE_STORAGE_KEY = 'theme'
export const BROWSER_COLORS = { light: '#c62828', dark: '#1e1e1e' }

export const theme = createTheme({
  cssVariables: { colorSchemeSelector: 'data-theme' },
  colorSchemes: {
    light: {
      palette: {
        primary: { main: '#c62828' },
        secondary: { main: '#2e7d32' },
        background: { default: '#f5f5f5', paper: '#ffffff' },
      },
    },
    dark: {
      palette: {
        primary: { main: '#ef5350' },
        secondary: { main: '#81c784' },
        background: { default: '#121212', paper: '#1e1e1e' },
      },
    },
  },
  shape: { borderRadius: 8 },
  typography: {
    fontFamily: "'Roboto Variable', Roboto, Helvetica, Arial, sans-serif",
    h3: { fontWeight: 700 },
    h4: { fontWeight: 700 },
    h5: { fontWeight: 700 },
    h6: { fontWeight: 600 },
  },
  components: {
    // Кнопки и карточки со ссылками переходят между страницами без перезагрузки.
    MuiButtonBase: { defaultProps: { LinkComponent: Link } },
    MuiCssBaseline: {
      styleOverrides: {
        ':root': { '--tint-strong': '28%', '--tint-soft': '9%' },
        '[data-theme="dark"]': { '--tint-strong': '36%', '--tint-soft': '11%' },
        html: { scrollBehavior: 'smooth' },
        '.ornament': {
          display: 'block',
          width: '100%',
          aspectRatio: '1',
          background:
            'radial-gradient(circle at 50% 38%, color-mix(in srgb, var(--tint) var(--tint-strong), var(--mui-palette-background-paper)), color-mix(in srgb, var(--tint) var(--tint-soft), var(--mui-palette-background-paper)))',
        },
        '@media (prefers-reduced-motion: reduce)': { html: { scrollBehavior: 'auto' } },
      },
    },
  },
})
