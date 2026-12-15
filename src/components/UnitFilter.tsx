import { NativeSelect, NativeSelectOption } from '@/components/ui/native-select'
import { Label } from '@/components/ui/label'

interface Props {
  units: { id: number; name: string }[]
  value: number | null
  onChange: (unitId: number | null) => void
}

export function UnitFilter({ units, value, onChange }: Props) {
  return (
    <div className="flex flex-col gap-1.5 sm:flex-row sm:items-center sm:gap-2">
      <Label htmlFor="unit-filter">Подразделение</Label>
      <NativeSelect
        id="unit-filter"
        className="h-11 md:h-9"
        value={value === null ? 'all' : String(value)}
        onChange={(event) => onChange(event.target.value === 'all' ? null : Number(event.target.value))}
      >
        <NativeSelectOption value="all">Вся компания</NativeSelectOption>
        {units.map((unit) => (
          <NativeSelectOption key={unit.id} value={String(unit.id)}>
            {unit.name}
          </NativeSelectOption>
        ))}
      </NativeSelect>
    </div>
  )
}
