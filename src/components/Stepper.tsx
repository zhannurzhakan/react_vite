import ButtonGroup from '@mui/material/ButtonGroup'
import Button from '@mui/material/Button'
import AddIcon from '@mui/icons-material/Add'
import RemoveIcon from '@mui/icons-material/Remove'

interface Props {
  name: string
  quantity: number
  onChange: (quantity: number) => void
}

export function Stepper({ name, quantity, onChange }: Props) {
  return (
    <ButtonGroup variant="outlined" color="inherit" aria-label={`Количество: ${name}`}>
      <Button aria-label={`Уменьшить: ${name}`} onClick={() => onChange(quantity - 1)}>
        <RemoveIcon fontSize="small" />
      </Button>
      <Button component="span" aria-live="polite" sx={{ pointerEvents: 'none', fontWeight: 700 }}>
        {quantity}
      </Button>
      <Button aria-label={`Увеличить: ${name}`} onClick={() => onChange(quantity + 1)}>
        <AddIcon fontSize="small" />
      </Button>
    </ButtonGroup>
  )
}
