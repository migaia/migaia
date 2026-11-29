import { Alert, AlertDescription, AlertTitle } from '@migaia/part-plugin-shadcn/ui/alert'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '@migaia/part-plugin-shadcn/ui/table'
import {
  definePart,
  type ICellComponent,
  type IColumn,
  type IResourceSnapshot,
  type IRootProps
} from '@migaia/part-host'
import type { IDataTableRow } from './cell.tsx'
import { DataTableRow } from './row.tsx'
import { DataTableSkeletonRow } from './skeleton-row.tsx'

/** Keys of the three loading placeholder rows (fixed count). */
const SKELETON_KEYS = ['s0', 's1', 's2'] as const

/**
 * Shadcn DataTable: columns are a prop (edited in the editor's column editor). Rows come from
 * `rows` (an array binding) or `source` (a resource snapshot, which also drives the loading, error
 * and empty states). A `button` column emits `rowAction` with `{ action, id }`.
 */
export default definePart({
  component: 'DataTable',
  props: {
    columns: 'columns',
    rows: 'array',
    source: 'resource',
    currency: 'string',
    emptyText: 'string',
    caption: 'string'
  },
  events: ['rowAction']
})

/** Props accepted by `DataTable`. */
type IDataTableProps = {
  readonly columns?: readonly IColumn[]
  readonly cells?: Readonly<Record<number, ICellComponent>>
  readonly rows?: readonly IDataTableRow[]
  readonly source?: IResourceSnapshot<readonly IDataTableRow[]>
  readonly currency?: string
  readonly emptyText?: string
  readonly caption?: string
  readonly onRowAction?: (detail: { action: string; id: unknown }) => void
} & IRootProps

/** The table with its loading, error, and empty states. */
export function DataTable(props: IDataTableProps) {
  /** Configured column definitions. */
  const columns = props.columns ?? []
  /** Effective rows resolved from `source` snapshot or direct `rows` prop. */
  const rows = props.source ? (props.source.data ?? []) : (props.rows ?? [])
  /** Current data status (`loading`, `ready`, or `error`). */
  const status = props.source?.status ?? 'ready'
  if (status === 'error')
    return (
      <Alert variant="destructive">
        <AlertTitle>Failed to load</AlertTitle>
        <AlertDescription>{props.source?.error?.message ?? 'Unknown error'}</AlertDescription>
      </Alert>
    )
  return (
    <div {...props.attrs} style={props.style} className="rounded-lg border">
      <Table>
        <TableHeader>
          <TableRow>
            {columns.map((c, colIndex) => (
              <TableHead
                key={`${colIndex}-${c.field}-${c.header}`}
                className={
                  c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : ''
                }
              >
                {c.header}
              </TableHead>
            ))}
          </TableRow>
        </TableHeader>
        <TableBody>
          {status === 'loading' && rows.length === 0
            ? SKELETON_KEYS.map((key) => <DataTableSkeletonRow key={key} columns={columns} />)
            : rows.map((row, i) => (
                <DataTableRow
                  key={String(row.id ?? i)}
                  row={row}
                  columns={columns}
                  cells={props.cells}
                  currency={props.currency}
                  onRowAction={props.onRowAction}
                />
              ))}
          {status === 'ready' && rows.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={Math.max(columns.length, 1)}
                className="h-20 text-center text-muted-foreground"
              >
                {props.emptyText ?? 'No results.'}
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>
      {props.caption && (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">{props.caption}</p>
      )}
    </div>
  )
}
