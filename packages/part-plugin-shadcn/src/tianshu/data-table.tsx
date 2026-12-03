import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuTableColumn } from './types.ts'

/** Props for `TianshuEmptyState`. */
export type ITianshuEmptyStateProps = {
  readonly title: string
  readonly description?: ReactNode
  readonly icon?: ReactNode
  readonly primaryAction?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/** Normative centered empty state panel with a single primary action slot. */
export function TianshuEmptyState(props: ITianshuEmptyStateProps): ReactElement {
  const action = props.primaryAction ?? props.children
  return (
    <div className={cn('ts-empty', props.className)}>
      {props.icon !== undefined ? <div className="ts-empty-ico">{props.icon}</div> : null}
      <h3>{props.title}</h3>
      {props.description !== undefined ? <p>{props.description}</p> : null}
      {action !== undefined ? <div className="ts-empty-act">{action}</div> : null}
    </div>
  )
}

/** Props for `TianshuTableSkeleton`. */
export type ITianshuTableSkeletonProps = {
  readonly columns: number
  readonly rows?: number
  readonly ariaLabel?: string
  readonly shimmerSlot?: ReactNode
  readonly className?: string
}

/** Normative 52px-row loading skeleton matching `TianshuDataTable` geometry. */
export function TianshuTableSkeleton(props: ITianshuTableSkeletonProps): ReactElement {
  const rowCount = Math.max(1, props.rows ?? 4)
  const colCount = Math.max(1, props.columns)
  const rowIndexes = Array.from({ length: rowCount }, (_, i) => i)
  const colIndexes = Array.from({ length: colCount }, (_, i) => i)
  return (
    <div className={cn('relative overflow-hidden rounded-[var(--r-panel)]', props.className)}>
      {props.shimmerSlot !== undefined ? (
        <div
          aria-hidden="true"
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none', zIndex: 1 }}
        >
          {props.shimmerSlot}
        </div>
      ) : null}
      <table className="ts-table" aria-busy="true" aria-label={props.ariaLabel}>
        <thead>
          <tr>
            {colIndexes.map((c) => (
              <th key={c}>
                <span className="ts-skel ts-skel-head" />
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rowIndexes.map((r) => (
            <tr key={r}>
              {colIndexes.map((c) => (
                <td key={c}>
                  <span className="ts-skel" />
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** Props for `TianshuDataTable`. */
export type ITianshuDataTableProps<T> = {
  readonly columns: readonly ITianshuTableColumn<T>[]
  readonly rows: readonly T[]
  readonly rowKey?: (row: T, index: number) => string
  readonly onRowClick?: (row: T) => void
  readonly loading?: boolean
  readonly skeletonRows?: number
  readonly loadingAriaLabel?: string
  readonly empty?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/** Renders one table cell from either `col.render` or a declarative JSON `col.field`. */
function renderDataCell<T>(col: ITianshuTableColumn<T>, row: T): ReactNode {
  if (col.render !== undefined) return col.render(row)
  const rec = row as Record<string, unknown>
  const raw = rec[col.field ?? col.id]
  const text = raw === undefined || raw === null || raw === '' ? '—' : String(raw)
  if (col.tag === true) return <span className="ts-tag">{text}</span>
  if (col.monoField !== undefined && rec[col.monoField] === true) {
    return <code className="ts-mono font-mono">{text}</code>
  }
  if (col.bold === true) return <b>{text}</b>
  return text
}

/**
 * Normative data table with 52px rows, hover tint, tabular numbers, monospace IDs, and right
 * actions.
 */
export function TianshuDataTable<T>(props: ITianshuDataTableProps<T>): ReactElement {
  if (props.loading === true) {
    return (
      <TianshuTableSkeleton
        columns={Math.max(1, props.columns.length)}
        rows={props.skeletonRows}
        ariaLabel={props.loadingAriaLabel}
        className={props.className}
      />
    )
  }
  const emptyNode = props.empty ?? props.children
  if (props.rows.length === 0 && emptyNode !== undefined) {
    return <>{emptyNode}</>
  }
  return (
    <table className={cn('ts-table', props.className)}>
      <thead>
        <tr>
          {props.columns.map((col) => (
            <th key={col.id} className={col.align === 'right' ? 'ts-actions' : undefined}>
              {col.header}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {props.rows.map((row, idx) => {
          const rec = row as Record<string, unknown>
          const key = props.rowKey ? props.rowKey(row, idx) : String(rec.id ?? idx)
          return (
            <tr
              key={key}
              onClick={props.onRowClick !== undefined ? () => props.onRowClick?.(row) : undefined}
              className={props.onRowClick !== undefined ? 'cursor-pointer' : undefined}
            >
              {props.columns.map((col) => (
                <td
                  key={col.id}
                  className={cn(
                    col.align === 'right' ? 'ts-actions' : undefined,
                    col.numeric === true ? 'ts-num' : undefined,
                    col.mono === true ? 'ts-mono' : undefined,
                    col.muted === true ? 'ts-muted' : undefined
                  )}
                >
                  {renderDataCell(col, row)}
                </td>
              ))}
            </tr>
          )
        })}
      </tbody>
    </table>
  )
}
