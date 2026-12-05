import { definePart } from '@migaia/part-host'
import { DataTableGrid, type IDataTableProps } from './row.tsx'

/** Orders DataTable over bound `rows` or a resource `source` snapshot, with `rowAction`. */
export default definePart({
  component: 'DataTable',
  escape: {
    reason: 'renders rows by columns, each column with its own cell part',
    kind: 'native-render'
  },
  editor: {
    title: { zh: '订单数据表格', en: 'Order Data Table' },
    description: { zh: '订单列表与状态表格', en: 'Orders table with status badges' },
    category: { zh: '数据展示', en: 'Data Display' },
    examples: [
      {
        columns: [
          { field: 'id', header: { zh: '订单号', en: 'Order ID' } },
          { field: 'customer', header: { zh: '客户', en: 'Customer' } }
        ],
        rows: [{ id: 'ORD-1001', customer: { zh: '林薇', en: 'Lin Wei' } }],
        currency: { zh: '¥', en: '$' }
      },
      { source: { status: 'ready', data: [{ id: 'ORD-1002' }] } }
    ]
  },
  props: { columns: 'columns', rows: 'array', source: 'resource', currency: 'string' },
  events: ['rowAction'],
  eventPayloads: { rowAction: { type: 'shape', fields: { action: 'string', id: 'string' } } }
})

/** Orders table; the error line stands in for it while the bound resource has failed. */
export function DataTable(props: IDataTableProps) {
  /** Rows of the resource snapshot when one is bound, else the rows prop. */
  const rows = props.source ? (props.source.data ?? []) : (props.rows ?? [])
  /** True while the bound resource has failed. */
  const failed = props.source?.status === 'error'
  return (
    <div {...props.attrs} style={props.style} className="overflow-x-auto rounded-lg border">
      <p role="alert" hidden={!failed} className="p-3 text-sm text-destructive">
        {props.source?.error?.message}
      </p>
      <DataTableGrid {...props} columns={props.columns ?? []} rows={rows} hidden={failed} />
    </div>
  )
}
