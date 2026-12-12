import type { ReactNode } from 'react'
import Button from '@mui/material/Button'
import Stack from '@mui/material/Stack'
import Typography from '@mui/material/Typography'

interface Props {
  icon: ReactNode
  title: string
  action: string
  children?: ReactNode
}

export function EmptyState({ icon, title, action, children }: Props) {
  return (
    <Stack spacing={2} sx={{ alignItems: 'center', textAlign: 'center', py: 8 }}>
      {icon}
      <Typography variant="h5" component="h1">
        {title}
      </Typography>
      {children}
      <Button href="/" variant="contained" size="large">
        {action}
      </Button>
    </Stack>
  )
}
