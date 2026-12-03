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
export function alignClass(column: IColumn): string {
  if (column.align === 'right') return 'text-right'
  if (column.align === 'center') return 'text-center'
  return 'text-left'
}

/** Renders the `<table>` header row and body rows using shared column alignment and `DataTableRow`. */
export function DataTableBody(props: {
  readonly columns: readonly IColumn[]
  readonly rows: readonly IDataTableRow[]
  readonly cells?: Readonly<Record<number, ICellComponent>>
  readonly currency?: string
  readonly onRowAction?: (detail: { action: string; id: unknown }) => void
}) {
  return (
    <table className="w-full caption-bottom text-sm">
      <thead className="border-b bg-muted/30">
        <tr>
          {props.columns.map((c, colIndex) => (
            <th
              key={`${colIndex}-${c.field}-${c.header}`}
              className={`h-10 px-3 font-medium text-muted-foreground ${alignClass(c)}`}
            >
              {c.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row, i) => (
          <DataTableRow
            key={String(row.id ?? i)}
            row={row}
            columns={props.columns}
            cells={props.cells}
            currency={props.currency}
            onRowAction={props.onRowAction}
          />
        ))}
      </tbody>
    </table>
  )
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
