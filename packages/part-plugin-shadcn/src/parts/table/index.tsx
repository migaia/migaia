/**
 * Shared shadcn Table part (`shadcn:table`) supporting structured `columns`/`rows` or composable
 * `children`.
 */
import type { ReactNode } from 'react'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from '../../ui/table.tsx'
import { definePart, type ICellComponent, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import {
  resolveTableColumnKey,
  StructuredTableRow,
  type ISimpleTableColumn,
  type ISimpleTableRow
} from './structured-row.tsx'

/** Props accepted by `ShadcnTable`. */
type IShadcnTableProps = {
  readonly caption?: string
  readonly columns?: readonly ISimpleTableColumn[]
  readonly rows?: readonly ISimpleTableRow[]
  readonly cells?: Readonly<Record<number, ICellComponent>>
  readonly emptyText?: string
  readonly testId?: string
  readonly onAction?: (detail: { action: string; id: unknown }) => void
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnTable',
  container: true,
  props: {
    caption: 'string',
    columns: 'columns',
    rows: 'array',
    emptyText: 'string',
    testId: 'string'
  },
  events: ['action'],
  editor: {
    category: 'display',
    title: { zh: '表格', en: 'Table' },
    label: 'Table',
    description: {
      zh: '结构化展示行列数据的表格组件',
      en: 'Structured data table supporting column/row bindings or custom table children.'
    },
    examples: [
      {
        caption: { zh: '近期订单', en: 'Recent items' },
        emptyText: { zh: '暂无数据', en: 'No rows.' }
      },
      {
        columns: [
          { key: 'name', header: 'Name' },
          { key: 'qty', header: 'Qty', align: 'right' }
        ],
        rows: [{ id: 1, name: 'Pencil', qty: 3 }],
        testId: 'shadcn-table'
      }
    ],
    preview: {
      children: [
        {
          tag: 'thead',
          children: [
            {
              tag: 'tr',
              children: [
                {
                  tag: 'th',
                  className: 'border-b border-border px-2 py-1 text-left font-medium',
                  text: { zh: '订单号', en: 'Order ID' }
                },
                {
                  tag: 'th',
                  className: 'border-b border-border px-2 py-1 text-left font-medium',
                  text: { zh: '状态', en: 'Status' }
                }
              ]
            }
          ]
        },
        {
          tag: 'tbody',
          children: [
            {
              tag: 'tr',
              children: [
                { tag: 'td', className: 'px-2 py-1', text: 'ORD-1001' },
                { tag: 'td', className: 'px-2 py-1', text: { zh: '已支付', en: 'Paid' } }
              ]
            }
          ]
        }
      ]
    },
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Table rendering structured `columns`/`rows` or custom table children with optional
 * `caption`.
 */
export function ShadcnTable(props: IShadcnTableProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Structured columns list when provided. */
  const columns = props.columns ?? []
  /** Structured rows list when provided. */
  const rows = props.rows ?? []

  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`rounded-lg border ${props.className ?? ''}`}
    >
      <Table>
        {props.caption ? <TableCaption>{props.caption}</TableCaption> : null}
        {columns.length > 0 ? (
          <>
            <TableHeader>
              <TableRow>
                {columns.map((col, colIndex) => (
                  <TableHead key={`${colIndex}-${resolveTableColumnKey(col)}`}>
                    {col.header}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    colSpan={columns.length}
                    className="h-16 text-center text-muted-foreground"
                  >
                    {props.emptyText ?? 'No rows.'}
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row, rowIndex) => (
                  <StructuredTableRow
                    key={String(row.id ?? rowIndex)}
                    row={row}
                    columns={columns}
                    cells={props.cells}
                    onAction={props.onAction}
                  />
                ))
              )}
            </TableBody>
          </>
        ) : (
          props.children
        )}
      </Table>
    </div>
  )
}
