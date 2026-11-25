/**
 * Pure React core UI components exported by `@migaia/part-plugin-shadcn` for generated TSX code
 * (`shadcn:button`, `shadcn:input`, `shadcn:textarea`, `shadcn:select`, `shadcn:switch`,
 * `shadcn:checkbox`, `shadcn:tabs`, `shadcn:card`, `shadcn:badge`, `shadcn:text`,
 * `shadcn:data-table`, `shadcn:scroll-area`, `shadcn:tooltip`, `shadcn:dialog`, `shadcn:progress`,
 * `shadcn:skeleton`).
 */
import type { ComponentType, ReactNode } from 'react'

/** Shared shadcn button component (`shadcn:button`). */
export function Button(props: {
  readonly label?: string
  readonly variant?: string
  readonly size?: string
  readonly disabled?: boolean
  readonly children?: ReactNode
  readonly onPress?: () => void
}): ReactNode {
  return (
    <button
      type="button"
      data-slot="button"
      data-variant={props.variant ?? 'default'}
      data-size={props.size ?? 'default'}
      disabled={props.disabled}
      onClick={() => props.onPress?.()}
    >
      {props.children ?? props.label}
    </button>
  )
}

/** Text input component (`shadcn:input`). */
export function Input(props: {
  readonly value?: string
  readonly placeholder?: string
  readonly type?: string
  readonly disabled?: boolean
  readonly onChange?: (value: string) => void
  readonly onSubmit?: (value: string) => void
}): ReactNode {
  return (
    <input
      data-slot="input"
      type={props.type ?? 'text'}
      value={props.value ?? ''}
      placeholder={props.placeholder}
      disabled={props.disabled}
      onChange={(event) => props.onChange?.(event.target.value)}
      onKeyDown={(event) => {
        if (event.key === 'Enter') props.onSubmit?.(event.currentTarget.value)
      }}
    />
  )
}

/** Multi-line textarea component (`shadcn:textarea`). */
export function Textarea(props: {
  readonly value?: string
  readonly placeholder?: string
  readonly rows?: number
  readonly onChange?: (value: string) => void
}): ReactNode {
  return (
    <textarea
      data-slot="textarea"
      value={props.value ?? ''}
      placeholder={props.placeholder}
      rows={props.rows}
      onChange={(event) => props.onChange?.(event.target.value)}
    />
  )
}

/** Option select component (`shadcn:select`). */
export function Select(props: {
  readonly value?: string
  readonly options?: readonly (string | { readonly value: string; readonly label: string })[]
  readonly placeholder?: string
  readonly onChange?: (value: string) => void
}): ReactNode {
  return (
    <select
      data-slot="select"
      value={props.value ?? ''}
      onChange={(event) => props.onChange?.(event.target.value)}
    >
      {props.placeholder ? <option value="">{props.placeholder}</option> : null}
      {(props.options ?? []).map((opt) => {
        /** Option value string. */
        const val = typeof opt === 'string' ? opt : opt.value
        /** Option label text. */
        const label = typeof opt === 'string' ? opt : opt.label
        return (
          <option key={val} value={val}>
            {label}
          </option>
        )
      })}
    </select>
  )
}

/** Toggle switch component (`shadcn:switch`). */
export function Switch(props: {
  readonly checked?: boolean
  readonly label?: string
  readonly disabled?: boolean
  readonly onChange?: (checked: boolean) => void
}): ReactNode {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={Boolean(props.checked)}
      data-slot="switch"
      disabled={props.disabled}
      onClick={() => props.onChange?.(!props.checked)}
    >
      {props.label}
    </button>
  )
}

/** Checkbox component (`shadcn:checkbox`). */
export function Checkbox(props: {
  readonly checked?: boolean
  readonly label?: string
  readonly disabled?: boolean
  readonly onChange?: (checked: boolean) => void
}): ReactNode {
  return (
    <label data-slot="checkbox">
      <input
        type="checkbox"
        checked={Boolean(props.checked)}
        disabled={props.disabled}
        onChange={(event) => props.onChange?.(event.target.checked)}
      />
      {props.label ? <span>{props.label}</span> : null}
    </label>
  )
}

/** Tabs container (`shadcn:tabs`). */
export function Tabs(props: {
  readonly value?: string
  readonly tabs?: readonly { readonly value: string; readonly label: string }[]
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
}): ReactNode {
  return (
    <div data-slot="tabs" data-value={props.value}>
      <div role="tablist">
        {(props.tabs ?? []).map((tab) => (
          <button
            key={tab.value}
            type="button"
            role="tab"
            aria-selected={tab.value === props.value}
            onClick={() => props.onChange?.(tab.value)}
          >
            {tab.label}
          </button>
        ))}
      </div>
      <div>{props.children}</div>
    </div>
  )
}

/** Card container (`shadcn:card`). */
export function Card(props: {
  readonly title?: string
  readonly description?: string
  readonly children?: ReactNode
}): ReactNode {
  return (
    <section data-slot="card">
      {props.title ? <header data-slot="card-title">{props.title}</header> : null}
      {props.description ? <p data-slot="card-description">{props.description}</p> : null}
      <div data-slot="card-content">{props.children}</div>
    </section>
  )
}

/** Status badge (`shadcn:badge`). */
export function Badge(props: { readonly text?: string; readonly variant?: string }): ReactNode {
  return (
    <span data-slot="badge" data-variant={props.variant ?? 'default'}>
      {props.text}
    </span>
  )
}

/** Text display element (`shadcn:text`). */
export function Text(props: {
  readonly text?: string
  readonly variant?: string
  readonly children?: ReactNode
}): ReactNode {
  return (
    <span data-slot="text" data-variant={props.variant}>
      {props.children ?? props.text}
    </span>
  )
}

/** Props passed to a custom DataTable cell component (`role: 'cell'` or inline column template). */
export type IDataTableCellProps = {
  /** Full row record for this table row. */
  readonly row: Record<string, unknown>
  /** Raw cell value read from `row[col.field]`. */
  readonly value: unknown
}

/** Column descriptor accepted by `DataTable`. */
export type IDataTableColumn = {
  /** Row property name rendered by this column. */
  readonly field: string
  /** Column header label. */
  readonly header: string
}

/** Props for one rendered row inside `DataTable`. */
type IDataTableRowProps = {
  /** Column definitions. */
  readonly columns: readonly IDataTableColumn[]
  /** Row data object. */
  readonly row: Record<string, unknown>
  /** Optional map of column index to custom cell component. */
  readonly cells?: Readonly<Record<number, ComponentType<IDataTableCellProps>>>
}

/** Renders one `DataTable` row so cell rendering stays within one callback level. */
function DataTableRow(props: IDataTableRowProps): ReactNode {
  return (
    <tr>
      {props.columns.map((col, colIdx) => {
        /** Optional custom cell component for this column index. */
        const Cell = props.cells?.[colIdx]
        /** Field value for this column. */
        const value = props.row[col.field]
        return (
          <td key={col.field}>
            {Cell ? <Cell row={props.row} value={value} /> : String(value ?? '')}
          </td>
        )
      })}
    </tr>
  )
}

/** Generic data table component (`shadcn:data-table`). */
export function DataTable(props: {
  readonly columns?: readonly IDataTableColumn[]
  readonly rows?: readonly Record<string, unknown>[]
  readonly cells?: Readonly<Record<number, ComponentType<IDataTableCellProps>>>
  readonly emptyText?: string
  readonly caption?: string
}): ReactNode {
  /** Column list. */
  const cols = props.columns ?? []
  /** Row list. */
  const rows = Array.isArray(props.rows) ? props.rows : []
  return (
    <table data-slot="data-table">
      {props.caption ? <caption>{props.caption}</caption> : null}
      <thead>
        <tr>
          {cols.map((col) => (
            <th key={col.field}>{col.header}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.length === 0 ? (
          <tr>
            <td colSpan={Math.max(1, cols.length)}>{props.emptyText ?? 'No data'}</td>
          </tr>
        ) : (
          rows.map((row, idx) => (
            <DataTableRow
              key={String(row.id ?? idx)}
              columns={cols}
              row={row}
              cells={props.cells}
            />
          ))
        )}
      </tbody>
    </table>
  )
}

/** Scrollable region container (`shadcn:scroll-area`). */
export function ScrollArea(props: { readonly children?: ReactNode }): ReactNode {
  return (
    <div data-slot="scroll-area" style={{ overflow: 'auto' }}>
      {props.children}
    </div>
  )
}

/** Tooltip wrapper (`shadcn:tooltip`). */
export function Tooltip(props: {
  readonly content?: string
  readonly children?: ReactNode
}): ReactNode {
  return (
    <span data-slot="tooltip" title={props.content}>
      {props.children}
    </span>
  )
}

/** Dialog container (`shadcn:dialog`). */
export function Dialog(props: {
  readonly open?: boolean
  readonly title?: string
  readonly description?: string
  readonly children?: ReactNode
}): ReactNode {
  if (!props.open) return null
  return (
    <div role="dialog" data-slot="dialog">
      {props.title ? <h2>{props.title}</h2> : null}
      {props.description ? <p>{props.description}</p> : null}
      {props.children}
    </div>
  )
}

/** Progress indicator (`shadcn:progress`). */
export function Progress(props: { readonly value?: number; readonly max?: number }): ReactNode {
  return <progress data-slot="progress" value={props.value ?? 0} max={props.max ?? 100} />
}

/** Loading skeleton placeholder (`shadcn:skeleton`). */
export function Skeleton(props: { readonly width?: string; readonly height?: string }): ReactNode {
  return (
    <div
      data-slot="skeleton"
      style={{ width: props.width ?? '100%', height: props.height ?? '1rem' }}
    />
  )
}
