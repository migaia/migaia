import type { ReactElement, ReactNode } from 'react'
import { cn } from '../lib/utils.ts'
import { TianshuSegmentedControl } from './segmented-control.tsx'
import type { ITianshuListFilter } from './types.ts'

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
 * Normative list page composition: page head, optional tabs, toolbar, and table/empty/skeleton
 * body.
 */
export function TianshuListPage(props: ITianshuListPageProps): ReactElement {
  const showToolbar =
    props.onSearchChange !== undefined ||
    (props.filters !== undefined && props.filters.length > 0) ||
    props.countLabel !== undefined ||
    props.toolbarExtra !== undefined

  return (
    <div className={cn('ts-list-page', props.className)}>
      {props.head}
      {props.tabs}
      <div className="ts-list-body">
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
              <TianshuSegmentedControl
                items={props.filters}
                value={props.activeFilter ?? props.filters[0]?.id ?? ''}
                onChange={(id) => props.onFilterChange?.(id)}
                ariaLabel={props.filtersAriaLabel}
              />
            ) : null}
            {props.toolbarExtra}
            {props.countLabel !== undefined ? (
              <span className="ts-faint ml-auto text-[13px]">{props.countLabel}</span>
            ) : null}
          </div>
        ) : null}
        {props.children}
      </div>
    </div>
  )
}
