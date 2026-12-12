import { useEffect } from 'react'
import AppBar from '@mui/material/AppBar'
import Badge from '@mui/material/Badge'
import Box from '@mui/material/Box'
import Button from '@mui/material/Button'
import Container from '@mui/material/Container'
import IconButton from '@mui/material/IconButton'
import Toolbar from '@mui/material/Toolbar'
import Tooltip from '@mui/material/Tooltip'
import { useColorScheme } from '@mui/material/styles'
import DarkModeIcon from '@mui/icons-material/DarkModeOutlined'
import LightModeIcon from '@mui/icons-material/LightModeOutlined'
import ParkIcon from '@mui/icons-material/Park'
import CartIcon from '@mui/icons-material/ShoppingCartOutlined'
import { BROWSER_COLORS } from '../theme.ts'

export function Header({ shopName, count }: { shopName: string; count: number }) {
  const { mode, systemMode, setMode } = useColorScheme()
  const current = (mode === 'system' ? systemMode : mode) ?? 'light'
  const next = current === 'dark' ? 'light' : 'dark'
  const toggleLabel = next === 'dark' ? 'Включить тёмную тему' : 'Включить светлую тему'

  useEffect(() => {
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BROWSER_COLORS[current])
  }, [current])

  return (
    <AppBar position="sticky">
      <Container maxWidth="lg">
        <Toolbar disableGutters>
          <Box sx={{ mr: 'auto' }}>
            <Button href="/" color="inherit" size="large" startIcon={<ParkIcon />} sx={{ textTransform: 'none', fontWeight: 700, ml: -1 }}>
              {shopName}
            </Button>
          </Box>
          <Tooltip title={toggleLabel}>
            <IconButton color="inherit" onClick={() => setMode(next)} aria-label={toggleLabel}>
              {current === 'dark' ? <LightModeIcon /> : <DarkModeIcon />}
            </IconButton>
          </Tooltip>
          <IconButton href="/cart" color="inherit" edge="end" aria-label={`Корзина, товаров: ${count}`}>
            <Badge badgeContent={count} color="secondary">
              <CartIcon />
            </Badge>
          </IconButton>
        </Toolbar>
      </Container>
    </AppBar>
  )
}
