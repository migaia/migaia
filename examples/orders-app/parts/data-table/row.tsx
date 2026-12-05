import { TableCell, TableRow } from '@migaia/part-plugin-shadcn/ui/table'
import type { ICellComponent, IColumn, IResourceSnapshot, IRootProps } from '@migaia/part-host'

/** A DataTable row record with an optional identifier. */
export type IDataTableRow = Readonly<Record<string, unknown>> & { readonly id?: unknown }

/** Props accepted by `DataTable`. */
export type IDataTableProps = {
  readonly columns?: readonly IColumn[]
  readonly cells?: Readonly<Record<number, ICellComponent>>
  readonly rows?: readonly IDataTableRow[]
  readonly source?: IResourceSnapshot<readonly IDataTableRow[]>
  readonly currency?: string
  readonly onRowAction?: (detail: { action: string; id: unknown }) => void
} & IRootProps

/** Props accepted by `DataTableGrid`: the columns, the rows, and whether the grid is hidden. */
type IDataTableGridProps = Pick<IDataTableProps, 'cells' | 'currency' | 'onRowAction'> & {
  readonly columns: readonly IColumn[]
  readonly rows: readonly IDataTableRow[]
  readonly hidden: boolean
}

/** Text alignment utility per column `align`; a column without one aligns left. */
const ALIGN = { left: 'text-left', right: 'text-right', center: 'text-center' } as const

/** Cell of a column without a cell part: the value as text. */
const TextCell: ICellComponent = (props) => String(props.value ?? '')

/** The table: one header cell per column, then one body row per record. */
export function DataTableGrid(props: IDataTableGridProps) {
  return (
    <table hidden={props.hidden} className="w-full caption-bottom text-sm">
      <thead className="border-b bg-muted/30">
        <tr>
          {props.columns.map((c, colIndex) => (
            <th
              key={`${colIndex}-${c.field}-${c.header}`}
              className={`h-10 px-3 font-medium text-muted-foreground ${ALIGN[c.align ?? 'left']}`}
            >
              {c.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row, i) => (
          <DataTableRow key={String(row.id ?? i)} {...props} row={row} />
        ))}
      </tbody>
    </table>
  )
}

/** One body row: each column's cell part with the cell props, or the value as text. */
function DataTableRow(props: IDataTableGridProps & { readonly row: IDataTableRow }) {
  return (
    <TableRow>
      {props.columns.map((c, colIndex) => {
        /** Cell part of this column. */
        const Cell = props.cells?.[colIndex] ?? TextCell
        return (
          <TableCell
            key={`${colIndex}-${c.field}-${c.header}`}
            className={ALIGN[c.align ?? 'left']}
          >
            <Cell
              {...(c.cellProps ?? {})}
              value={props.row[c.field]}
              row={props.row}
              column={c}
              currency={props.currency}
              onAction={props.onRowAction}
            />
          </TableCell>
        )
      })}
    </TableRow>
  )
}
