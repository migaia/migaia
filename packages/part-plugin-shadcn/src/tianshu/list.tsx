import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import type { ITianshuListFilter, ITianshuTableColumn } from './types.ts'

/** Props for `TianshuEmptyState`. */
export type ITianshuEmptyStateProps = {
  readonly title: string
  readonly description?: ReactNode
  readonly icon?: ReactNode
  readonly primaryAction?: ReactNode
  readonly className?: string
}

/** Normative centered empty state panel with a single primary action slot. */
export function TianshuEmptyState(props: ITianshuEmptyStateProps): ReactElement {
  return (
    <div className={cn('ts-empty', props.className)}>
      {props.icon !== undefined ? <div className="ts-empty-ico">{props.icon}</div> : null}
      <h3>{props.title}</h3>
      {props.description !== undefined ? <p>{props.description}</p> : null}
      {props.primaryAction !== undefined ? (
        <div className="ts-empty-act">{props.primaryAction}</div>
      ) : null}
    </div>
  )
}

/** Props for `TianshuTableSkeleton`. */
export type ITianshuTableSkeletonProps = {
  readonly columns: number
  readonly rows?: number
  readonly ariaLabel?: string
  readonly className?: string
}

/** Normative 52px-row loading skeleton matching `TianshuDataTable` geometry. */
export function TianshuTableSkeleton(props: ITianshuTableSkeletonProps): ReactElement {
  /** Number of skeleton body rows to render. */
  const rowCount = Math.max(1, props.rows ?? 4)
  /** Number of skeleton columns to render. */
  const colCount = Math.max(1, props.columns)
  /** Row indices for deterministic keys. */
  const rowIndexes = Array.from({ length: rowCount }, (_, i) => i)
  /** Column indices for deterministic keys. */
  const colIndexes = Array.from({ length: colCount }, (_, i) => i)
  return (
    <table
      className={cn('ts-table', props.className)}
      aria-busy="true"
      aria-label={props.ariaLabel}
    >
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
  )
}

/** Props for `TianshuDataTable`. */
export type ITianshuDataTableProps<T> = {
  readonly columns: readonly ITianshuTableColumn<T>[]
  readonly rows: readonly T[]
  readonly rowKey: (row: T) => string
  readonly onRowClick?: (row: T) => void
  readonly loading?: boolean
  readonly skeletonRows?: number
  readonly loadingAriaLabel?: string
  readonly empty?: ReactNode
  readonly className?: string
}

/**
 * Normative data table with header row, 52px rows, hover tint, tabular numbers, monospace IDs, and
 * right-aligned row actions.
 */
export function TianshuDataTable<T>(props: ITianshuDataTableProps<T>): ReactElement {
  if (props.loading === true) {
    return (
      <TianshuTableSkeleton
        columns={props.columns.length}
        rows={props.skeletonRows}
        ariaLabel={props.loadingAriaLabel}
        className={props.className}
      />
    )
  }
  if (props.rows.length === 0 && props.empty !== undefined) {
    return <>{props.empty}</>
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
        {props.rows.map((row) => (
          <tr
            key={props.rowKey(row)}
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
                {col.render(row)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  )
}

/** Props for `TianshuListPage`. */
export type ITianshuListPageProps = {
  readonly head?: ReactNode
  readonly tabs?: ReactNode
  readonly searchValue?: string
  readonly searchPlaceholder?: string
  readonly searchAriaLabel?: string
  readonly onSearchChange?: (value: string) => void
  readonly filters?: readonly ITianshuListFilter[]
  readonly activeFilter?: string
  readonly onFilterChange?: (id: string) => void
  readonly filtersAriaLabel?: string
  readonly countLabel?: ReactNode
  readonly toolbarExtra?: ReactNode
  readonly children?: ReactNode
  readonly className?: string
}

/**
 * Normative list page composition: page head, optional tabs, toolbar (search + segmented filters +
 * count), and table/empty/skeleton body.
 */
export function TianshuListPage(props: ITianshuListPageProps): ReactElement {
  /** Whether the toolbar should render any controls. */
  const showToolbar =
    props.onSearchChange !== undefined ||
    (props.filters !== undefined && props.filters.length > 0) ||
    props.countLabel !== undefined ||
    props.toolbarExtra !== undefined

  return (
    <div className={cn('grid gap-[var(--s6)]', props.className)}>
      {props.head}
      {props.tabs}
      {showToolbar ? (
        <div className="ts-toolbar">
          {props.onSearchChange !== undefined ? (
            <input
              type="search"
              className="ts-input"
              value={props.searchValue ?? ''}
              placeholder={props.searchPlaceholder}
              aria-label={props.searchAriaLabel}
              onChange={(event) => props.onSearchChange?.(event.target.value)}
            />
          ) : null}
          {props.filters !== undefined && props.filters.length > 0 ? (
            <div className="ts-filters" role="group" aria-label={props.filtersAriaLabel}>
              {props.filters.map((filter) => {
                /** Whether this filter chip is selected. */
                const on = filter.id === props.activeFilter
                return (
                  <button
                    key={filter.id}
                    type="button"
                    aria-pressed={on}
                    className={on ? 'ts-on' : undefined}
                    onClick={() => props.onFilterChange?.(filter.id)}
                  >
                    {filter.label}
                  </button>
                )
              })}
            </div>
          ) : null}
          {props.toolbarExtra}
          {props.countLabel !== undefined ? (
            <span className="ts-faint ml-auto text-[13px]">{props.countLabel}</span>
          ) : null}
        </div>
      ) : null}
      {props.children}
    </div>
  )
}
