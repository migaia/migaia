import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import type { IColumn } from '@migaia/part-host'

/** A DataTable row record with an optional identifier. */
export type IDataTableRow = Readonly<Record<string, unknown>> & { readonly id?: unknown }

/** Props accepted by `DataTableCell`. */
type IDataTableCellProps = {
  readonly column: IColumn
  readonly row: IDataTableRow
  readonly currency?: string
  readonly onAction?: (detail: { action: string; id: unknown }) => void
}

/** Maps a status-like value to a shadcn Badge variant. */
function badgeVariant(value: unknown): 'secondary' | 'default' | 'outline' {
  if (value === 'shipped') return 'secondary'
  if (value === 'paid') return 'default'
  return 'outline'
}

/** Renders one formatted DataTable cell (`text`, `money`, `badge`, `date`, or `button`). */
export function DataTableCell(props: IDataTableCellProps) {
  /** Column descriptor controlling cell format and action label. */
  const column = props.column
  /** Active row record. */
  const row = props.row
  /** Raw cell value read from the row field. */
  const value = row[column.field]
  switch (column.format) {
    case 'money':
      return (
        <>
          {props.currency}
          {String(value ?? '')}
        </>
      )
    case 'badge':
      return <Badge variant={badgeVariant(value)}>{String(value ?? '')}</Badge>
    case 'date':
      return <>{value ? new Date(String(value)).toLocaleDateString() : ''}</>
    case 'button':
      return (
        <Button
          size="xs"
          variant="outline"
          disabled={row.status === 'shipped'}
          onClick={() => props.onAction?.({ action: column.action ?? column.field, id: row.id })}
        >
          {column.label ?? column.header}
        </Button>
      )
    default:
      return <>{String(value ?? '')}</>
  }
}
