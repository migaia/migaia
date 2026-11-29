import { TableCell, TableRow } from '@migaia/part-plugin-shadcn/ui/table'
import type { ICellComponent, IColumn } from '@migaia/part-host'
import { DataTableCell, type IDataTableRow } from './cell.tsx'

/** Props accepted by `DataTableRow`. */
type IDataTableRowProps = {
  readonly row: IDataTableRow
  readonly columns: readonly IColumn[]
  readonly cells?: Readonly<Record<number, ICellComponent>>
  readonly currency?: string
  readonly onRowAction?: (detail: { action: string; id: unknown }) => void
}

/** Text alignment utility for a column. */
function alignClass(column: IColumn): string {
  return column.align === 'right' ? 'text-right' : column.align === 'center' ? 'text-center' : ''
}

/**
 * One DataTable body row: a custom or template cell when configured, else the built-in formatted
 * cell.
 */
export function DataTableRow(props: IDataTableRowProps) {
  return (
    <TableRow>
      {props.columns.map((c, colIndex) => {
        const CustomCell = props.cells?.[colIndex]
        return (
          <TableCell key={`${colIndex}-${c.field}-${c.header}`} className={alignClass(c)}>
            {CustomCell ? (
              <CustomCell
                {...(c.cellProps ?? {})}
                value={props.row[c.field]}
                row={props.row}
                column={c}
                currency={props.currency}
                onAction={props.onRowAction}
              />
            ) : (
              <DataTableCell
                column={c}
                row={props.row}
                currency={props.currency}
                onAction={props.onRowAction}
              />
            )}
          </TableCell>
        )
      })}
    </TableRow>
  )
}
