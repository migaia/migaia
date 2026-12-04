/**
 * Page window of a `shadcn:pagination`. A project derive calls `paginationState` with the current
 * page, page size and row total, and metadata composes one `shadcn:pagination-link` per page item
 * and one `shadcn:pagination-ellipsis` per gap through a template over `items`.
 */
import { createContext } from 'react'

/** Kinds of entry in the page window: a numbered page, or a gap standing for skipped pages. */
export const PaginationItemKind = {
  page: 'page',
  gap: 'gap'
} as const

export type PaginationItemKind = keyof typeof PaginationItemKind

/** One entry of the page window; a gap carries page `0`. */
export type IPaginationItem = {
  readonly key: string
  readonly kind: PaginationItemKind
  readonly page: number
}

/** Input of `paginationState`: 1-based current page, rows per page and total row count. */
export type IPaginationInput = {
  readonly page?: number
  readonly pageSize?: number
  readonly total?: number
}

/** Page window plus the targets and end flags of the previous and next steps. */
export type IPaginationState = {
  readonly page: number
  readonly pageCount: number
  readonly items: readonly IPaginationItem[]
  readonly previous: number
  readonly next: number
  readonly atFirst: boolean
  readonly atLast: boolean
}

/** Page counts up to this size list every page; longer ones show first, last and a window. */
const FULL_LIST_LIMIT = 7

/** Entry for page `page`. */
function pageItem(page: number): IPaginationItem {
  return { key: `page-${page}`, kind: PaginationItemKind.page, page }
}

/** Entry for the gap at `side` (`start` or `end`). */
function gapItem(side: string): IPaginationItem {
  return { key: `gap-${side}`, kind: PaginationItemKind.gap, page: 0 }
}

/**
 * Page entries for `page` of `pageCount`. At most seven entries: every page for short lists,
 * otherwise the first page, the pages next to `page`, the last page and a gap where pages are
 * skipped. Bounded work regardless of `pageCount`.
 */
function windowItems(page: number, pageCount: number): readonly IPaginationItem[] {
  /** Entries in display order. */
  const items: IPaginationItem[] = []
  if (pageCount <= FULL_LIST_LIMIT) {
    // Bounded by FULL_LIST_LIMIT.
    for (let entry = 1; entry <= pageCount; entry += 1) items.push(pageItem(entry))
    return items
  }
  /** First page of the window around `page`. */
  const start = Math.max(2, page - 1)
  /** Last page of the window around `page`. */
  const end = Math.min(pageCount - 1, page + 1)
  items.push(pageItem(1))
  if (start > 2) items.push(gapItem('start'))
  // Bounded: the window spans at most three pages.
  for (let entry = start; entry <= end; entry += 1) items.push(pageItem(entry))
  if (end < pageCount - 1) items.push(gapItem('end'))
  items.push(pageItem(pageCount))
  return items
}

/** Computes the page window for `input`, clamping the page into `1..pageCount`. */
export function paginationState(input: IPaginationInput): IPaginationState {
  /** Rows per page; at least one. */
  const pageSize = Math.max(1, Math.floor(input.pageSize ?? 10))
  /** Number of pages; at least one so an empty list still shows page 1. */
  const pageCount = Math.max(1, Math.ceil(Math.max(0, input.total ?? 0) / pageSize))
  /** Current page clamped into range. */
  const page = Math.min(pageCount, Math.max(1, Math.floor(input.page ?? 1)))
  return {
    page,
    pageCount,
    items: windowItems(page, pageCount),
    previous: Math.max(1, page - 1),
    next: Math.min(pageCount, page + 1),
    atFirst: page === 1,
    atLast: page === pageCount
  }
}

/** Current page, disabled flag and page reporter a `shadcn:pagination` shares with its items. */
export type IPaginationScope = {
  readonly page: number
  readonly disabled: boolean
  readonly select: (page: number) => void
}

/** Scope of the enclosing pagination; outside one, no page is current and picks are dropped. */
export const PaginationScope = createContext<IPaginationScope>({
  page: 0,
  disabled: false,
  select: () => undefined
})
