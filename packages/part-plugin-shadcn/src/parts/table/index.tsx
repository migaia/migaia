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
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import {
  StructuredTableRow,
  type ISimpleTableColumn,
  type ISimpleTableRow
} from './structured-row.tsx'

/** Props accepted by `ShadcnTable`. */
type IShadcnTableProps = {
  readonly caption?: string
  readonly columns?: readonly ISimpleTableColumn[]
  readonly rows?: readonly ISimpleTableRow[]
  readonly emptyText?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'ShadcnTable',
  container: true,
  props: {
    caption: 'string',
    columns: 'array',
    rows: 'array',
    emptyText: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    label: 'Table',
    description: 'Structured data table supporting column/row bindings or custom table children.',
    examples: [{ caption: 'Recent items', emptyText: 'No rows.' }],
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
                  <TableHead key={`${colIndex}-${col.key}`}>{col.header}</TableHead>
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
