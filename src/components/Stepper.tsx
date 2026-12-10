import { MinusIcon, PlusIcon } from './Icons.tsx'

interface Props {
  name: string
  quantity: number
  onChange: (quantity: number) => void
}

export function Stepper({ name, quantity, onChange }: Props) {
  return (
    <div className="stepper">
      <button type="button" aria-label={`Уменьшить: ${name}`} onClick={() => onChange(quantity - 1)}>
        <MinusIcon />
      </button>
      <span aria-live="polite">{quantity}</span>
      <button type="button" aria-label={`Увеличить: ${name}`} onClick={() => onChange(quantity + 1)}>
        <PlusIcon />
      </button>
    </div>
  )
}
