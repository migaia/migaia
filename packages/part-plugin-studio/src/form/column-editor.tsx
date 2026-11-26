/**
 * Studio DataTable column editor with live custom cell preview (`form/column-editor.tsx`): Renders
 * the active column format, custom cell part selection, `cellProps` summary, and invokes the
 * selected cell component immediately with sample row data and `cellProps`.
 */
import type { ReactElement, ReactNode } from 'react'
import type { ICellRenderProps, IColumn } from '@migaia/part-host'

/** Props accepted by `StudioColumnEditor`. */
export type IStudioColumnEditorProps = {
  readonly column: IColumn
  readonly availableCellIds: readonly string[]
  readonly sampleRow: Readonly<Record<string, unknown>>
  readonly cellRenderers?: Readonly<Record<string, (props: ICellRenderProps) => ReactNode>>
}

/** Renders the column configuration summary alongside a live preview of its custom cell renderer. */
export function StudioColumnEditor(props: IStudioColumnEditorProps): ReactElement {
  /** Sample cell value read from `sampleRow` using `column.field`. */
  const sampleValue = props.sampleRow[props.column.field]
  /** Resolved custom cell renderer when `column.format === 'custom'` and `column.cell` is bound. */
  const renderer =
    props.column.format === 'custom' && props.column.cell !== undefined
      ? props.cellRenderers?.[props.column.cell]
      : undefined
  /** Live rendered cell output passed `{ value, row, column, ...cellProps }`. */
  const preview =
    renderer !== undefined
      ? renderer({
          value: sampleValue,
          row: props.sampleRow,
          column: props.column,
          ...props.column.cellProps
        })
      : String(sampleValue ?? '')

  return (
    <section
      data-column-editor={props.column.field}
      data-column-format={props.column.format ?? 'text'}
      data-column-cell={props.column.cell ?? ''}
    >
      <div data-cell-options={props.availableCellIds.join(',')}>
        {props.availableCellIds.map((id) => (
          <span key={id} data-cell-option={id} aria-selected={props.column.cell === id}>
            {id}
          </span>
        ))}
      </div>
      <div data-cell-preview={props.column.field}>{preview}</div>
    </section>
  )
}
