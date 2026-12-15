import type { SummaryResponse } from '../../shared/api.ts'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Table, TableBody, TableCell, TableFooter, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { COMPA_WARNING_RATIO, TURNOVER_ALERT_PERCENT, compaSeverity, turnoverSeverity } from '../../shared/rules.ts'
import { formatMoney, formatNumber, formatPercent, formatRatio } from '../format.ts'
import { compaNote, turnoverNote } from '../severity.ts'
import { Flag } from './Flag.tsx'

const Turnover = ({ value }: { value: number | null }) => {
  const severity = turnoverSeverity(value)
  return <Flag severity={severity} note={turnoverNote(severity)}>{formatPercent(value)}</Flag>
}

const Compa = ({ value }: { value: number | null }) => {
  const severity = compaSeverity(value)
  return <Flag severity={severity} note={compaNote(severity)}>{formatRatio(value)}</Flag>
}

export function UnitTable({ data }: { data: SummaryResponse }) {
  const { byUnit, total, selected } = data

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Подразделения</h2>
        </CardTitle>
        <CardDescription>
          ФОТ — сумма окладов работающих на конец периода. Демо-правила подсветки: ▲ текучесть выше {TURNOVER_ALERT_PERCENT} %,
          ▼ compa-ratio ниже {formatRatio(COMPA_WARNING_RATIO)}.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Подразделение</TableHead>
              <TableHead className="text-right">Численность</TableHead>
              <TableHead className="text-right">Текучесть</TableHead>
              <TableHead className="text-right">Средний оклад</TableHead>
              <TableHead className="text-right">ФОТ</TableHead>
              <TableHead className="text-right">Compa-Ratio</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {byUnit.map((unit) => (
              <TableRow key={unit.id} data-state={unit.id === selected.unitId ? 'selected' : undefined}>
                <TableCell className="font-medium">{unit.name}</TableCell>
                <TableCell className="text-right tabular-nums">{formatNumber(unit.headcount)}</TableCell>
                <TableCell className="text-right tabular-nums"><Turnover value={unit.voluntaryTurnover} /></TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(unit.averageSalary)}</TableCell>
                <TableCell className="text-right tabular-nums">{formatMoney(unit.fot)}</TableCell>
                <TableCell className="text-right tabular-nums"><Compa value={unit.compaRatio} /></TableCell>
              </TableRow>
            ))}
          </TableBody>
          <TableFooter>
            <TableRow>
              <TableCell>Вся компания</TableCell>
              <TableCell className="text-right tabular-nums">{formatNumber(total.headcount)}</TableCell>
              <TableCell className="text-right tabular-nums"><Turnover value={total.voluntaryTurnover} /></TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(total.averageSalary)}</TableCell>
              <TableCell className="text-right tabular-nums">{formatMoney(total.fot)}</TableCell>
              <TableCell className="text-right tabular-nums"><Compa value={total.compaRatio} /></TableCell>
            </TableRow>
          </TableFooter>
        </Table>
      </CardContent>
    </Card>
  )
}
