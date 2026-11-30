import { definePart, type ICellComponent, type IColumn, type IResourceSnapshot, type IRootProps } from '@migaia/part-host'
import type { IDataTableRow } from './cell.tsx'
import { DataTableRow } from './row.tsx'

/** Orders DataTable supporting bound `rows` or resource `source` snapshots and `rowAction`. */
export default definePart({
  component: 'DataTable',
  editor: {
    title: { zh: '订单数据表格', en: 'Order Data Table' },
    description: { zh: '展示订单列表、状态标签与行操作的业务表格', en: 'Orders data table with status badges and row actions' },
    category: { zh: '数据展示', en: 'Data Display' },
    examples: [
      {
        columns: [{ field: 'id', header: '订单号' }, { field: 'customer', header: '客户' }, { field: 'amount', header: '金额', format: 'money', align: 'right' }, { field: 'status', header: '状态', format: 'badge' }],
        rows: [{ id: 'ORD-1001', customer: '林薇', amount: 1280, status: 'paid' }, { id: 'ORD-1002', customer: '陈明', amount: 640, status: 'shipped' }, { id: 'ORD-1003', customer: '周婷', amount: 920, status: 'new' }],
        currency: '¥',
        caption: '共 3 笔示例订单'
      }
    ]
  },
  props: { columns: 'columns', rows: 'array', source: 'resource', currency: 'string', emptyText: 'string', caption: 'string' },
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

/** Compact orders table with error, empty, and row-action states. */
export function DataTable(props: IDataTableProps) {
  /** Configured column definitions. */
  const columns = props.columns ?? []
  /** Effective rows resolved from `source` snapshot or direct `rows` prop. */
  const rows = props.source ? (props.source.data ?? []) : (props.rows ?? [])
  if (props.source?.status === 'error') {
    return <div role="alert" className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive">{props.source.error?.message ?? ''}</div>
  }
  return (
    <div {...props.attrs} style={props.style} className="overflow-x-auto rounded-lg border">
      <table className="w-full caption-bottom text-sm">
        <thead className="border-b bg-muted/30">
          <tr>
            {columns.map((c, colIndex) => (
              <th key={`${colIndex}-${c.field}-${c.header}`} className={`h-10 px-3 font-medium text-muted-foreground ${c.align === 'right' ? 'text-right' : c.align === 'center' ? 'text-center' : 'text-left'}`}>{c.header}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <DataTableRow key={String(row.id ?? i)} row={row} columns={columns} cells={props.cells} currency={props.currency} onRowAction={props.onRowAction} />
          ))}
        </tbody>
      </table>
      {rows.length === 0 && props.emptyText ? <p className="border-t px-3 py-6 text-center text-sm text-muted-foreground">{props.emptyText}</p> : null}
      {props.caption ? <p className="border-t px-3 py-2 text-xs text-muted-foreground">{props.caption}</p> : null}
    </div>
  )
}
