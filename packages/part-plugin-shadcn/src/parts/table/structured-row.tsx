/**
 * Structured table row sub-component for `shadcn:table`. Supports both simple `{ key, header }`
 * columns and codegen `IColumn` descriptors with module-constant `cells` renderers.
 */
import type { ComponentType, ReactNode } from 'react'
import type { ICellComponent, ICellRenderProps, IColumn } from '@migaia/part-host'
import { TableCell, TableRow } from '../../ui/table.tsx'

/** Structured column definition for `ShadcnTable` (simple `key` or codegen `IColumn` `field`). */
export type ISimpleTableColumn = {
  readonly key?: string
  readonly field?: string
  readonly header: string
  readonly align?: 'left' | 'right' | 'center'
  readonly cellProps?: Readonly<Record<string, unknown>>
}

/** Structured row record for `ShadcnTable`. */
export type ISimpleTableRow = Readonly<Record<string, unknown>> & { readonly id?: string | number }

/** Props accepted by `StructuredTableRow`. */
type IStructuredTableRowProps = {
  readonly row: ISimpleTableRow
  readonly columns: readonly ISimpleTableColumn[]
  readonly cells?: Readonly<Record<number, ICellComponent>>
  readonly onAction?: (detail: { action: string; id: unknown }) => void
}

/** Resolves the data field key of a structured table column. */
export function resolveTableColumnKey(col: ISimpleTableColumn): string {
  return col.field ?? col.key ?? ''
}

/** Normalizes a structured column into an `IColumn` passed to custom cell components. */
function toColumnContract(col: ISimpleTableColumn, field: string): IColumn {
  return {
    field,
    header: col.header,
    ...(col.align === undefined ? {} : { align: col.align }),
    ...(col.cellProps === undefined ? {} : { cellProps: col.cellProps })
  }
}

/** Resolves alignment utility class for a table cell. */
function alignClassOf(align: ISimpleTableColumn['align']): string {
  if (align === 'right') return 'text-right'
  if (align === 'center') return 'text-center'
  return ''
}

/** Renders one structured table row across the declared columns (keeps callback nesting to 1 level). */
export function StructuredTableRow(props: IStructuredTableRowProps) {
  return (
    <TableRow>
      {props.columns.map((col, colIndex) => {
        /** Resolved record key for this column. */
        const field = resolveTableColumnKey(col)
        /** Cell value extracted from the current row. */
        const value = props.row[field]
        /** Static cell component provided by codegen `cells` map, if any. */
        const CellComponent = props.cells?.[colIndex] as
          | ComponentType<ICellRenderProps<Record<string, unknown>>>
          | undefined
        /** Cell content rendered either by custom cell component or plain text. */
        const content: ReactNode =
          CellComponent !== undefined ? (
            <CellComponent
              {...col.cellProps}
              value={value}
              row={props.row}
              column={toColumnContract(col, field)}
              {...(props.onAction === undefined ? {} : { onAction: props.onAction })}
            />
          ) : (
            String(value ?? '')
          )
        return (
          <TableCell key={`${colIndex}-${field}`} className={alignClassOf(col.align)}>
            {content}
          </TableCell>
        )
      })}
    </TableRow>
  )
}
