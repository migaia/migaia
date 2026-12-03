import { definePart } from '@migaia/part-host'
import type { IDataTableProps } from './cell.tsx'
import { DataTableBody } from './row.tsx'

/** Orders DataTable supporting bound `rows` or resource `source` snapshots and `rowAction`. */
export default definePart({
  component: 'DataTable',
  editor: {
    title: { zh: '订单数据表格', en: 'Order Data Table' },
    description: { zh: '订单列表与状态表格', en: 'Orders table with status badges' },
    category: { zh: '数据展示', en: 'Data Display' },
    examples: [
      {
        columns: [
          { field: 'id', header: { zh: '订单号', en: 'Order ID' } },
          { field: 'customer', header: { zh: '客户', en: 'Customer' } },
          { field: 'amount', header: { zh: '金额', en: 'Amount' }, format: 'money', align: 'right' }
        ],
        rows: [{ id: 'ORD-1001', customer: { zh: '林薇', en: 'Lin Wei' }, amount: 1280 }],
        currency: { zh: '¥', en: '$' }
      }
    ]
  },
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

/** Compact orders table with error, empty, and row-action states. */
export function DataTable(props: IDataTableProps) {
  const columns = props.columns ?? []
  const rows = props.source ? (props.source.data ?? []) : (props.rows ?? [])
  if (props.source?.status === 'error') {
    return (
      <div
        role="alert"
        className="rounded-lg border border-destructive/40 p-3 text-sm text-destructive"
      >
        {props.source.error?.message ?? ''}
      </div>
    )
  }
  return (
    <div {...props.attrs} style={props.style} className="overflow-x-auto rounded-lg border">
      <DataTableBody {...props} columns={columns} rows={rows} />
      {rows.length === 0 && props.emptyText ? (
        <p className="border-t px-3 py-6 text-center text-sm text-muted-foreground">
          {props.emptyText}
        </p>
      ) : null}
      {props.caption ? (
        <p className="border-t px-3 py-2 text-xs text-muted-foreground">{props.caption}</p>
      ) : null}
    </div>
  )
}
