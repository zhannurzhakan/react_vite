import { Minus, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ButtonGroup, ButtonGroupText } from '@/components/ui/button-group'

interface Props {
  name: string
  quantity: number
  onChange: (quantity: number) => void
}

export function Stepper({ name, quantity, onChange }: Props) {
  return (
    <ButtonGroup aria-label={`Количество: ${name}`}>
      <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label={`Уменьшить: ${name}`} onClick={() => onChange(quantity - 1)}>
        <Minus />
      </Button>
      <ButtonGroupText className="min-w-10 justify-center tabular-nums" aria-live="polite">
        {quantity}
      </ButtonGroupText>
      <Button variant="outline" size="icon" className="size-11 md:size-9" aria-label={`Увеличить: ${name}`} onClick={() => onChange(quantity + 1)}>
        <Plus />
      </Button>
    </ButtonGroup>
  )
}
