/**
 * Virtualized list component (`framework/react/virtual-list.tsx`, Browser R10): Tracks container
 * `scrollTop` and renders ONLY the visible `[start..end)` row window with total-height spacer and
 * `translateY` offset (1 React component per `.tsx` file).
 */
import { useState, type ReactNode } from 'react'

/** Props accepted by `VirtualList`. */
export type IVirtualListProps<T = unknown> = {
  /** Full row dataset; only the visible slice is mounted into the DOM. */
  readonly rows: readonly T[]
  /** Fixed pixel height of each rendered row. */
  readonly itemHeight: number
  /** Extra buffer rows rendered above and below the visible viewport (default `3`). */
  readonly overscan?: number
  /** Scroll viewport container height in pixels (default `400`). */
  readonly height?: number
  /** Optional stable key extractor for each row. */
  readonly getKey?: (item: T, index: number) => string
  /** Row renderer invoked exclusively for indices inside `[start, end)`. */
  readonly renderRow: (item: T, index: number) => ReactNode
  /** Optional container CSS class name. */
  readonly className?: string
}

/** Fixed-height virtual scrolling list rendering only `[start..end)` visible rows. */
export function VirtualList<T = unknown>(props: IVirtualListProps<T>) {
  /** Current vertical scroll offset of the viewport container in pixels. */
  const [scrollTop, setScrollTop] = useState(0)
  /** Clamped row height preventing zero or negative division. */
  const itemHeight = Math.max(1, props.itemHeight)
  /** Effective viewport height in pixels. */
  const viewportHeight = Math.max(itemHeight, props.height ?? 400)
  /** Buffer rows rendered outside the visible viewport on each side. */
  const overscan = Math.max(0, props.overscan ?? 3)
  /** Total row count in `props.rows`. */
  const totalCount = props.rows.length
  /** Total virtual spacer height in pixels. */
  const totalHeight = totalCount * itemHeight
  /** First row index intersecting the viewport before overscan. */
  const firstVisible = Math.floor(scrollTop / itemHeight)
  /** Number of rows fitting within `viewportHeight`. */
  const visibleCount = Math.ceil(viewportHeight / itemHeight)
  /** Inclusive start index of the mounted row window. */
  const start = Math.max(0, firstVisible - overscan)
  /** Exclusive end index of the mounted row window. */
  const end = Math.min(totalCount, firstVisible + visibleCount + overscan)
  /** Vertical pixel translation positioning the rendered window. */
  const offsetY = start * itemHeight

  /** Rendered visible row elements strictly within `[start, end)`. */
  const visibleItems: ReactNode[] = []
  for (let i = start; i < end; i += 1) {
    /** Row datum at index `i`. */
    const item = props.rows[i]
    /** Stable React key for row `i`. */
    const key = props.getKey ? props.getKey(item, i) : String(i)
    visibleItems.push(
      <div key={key} data-virtual-index={i} style={{ height: itemHeight, boxSizing: 'border-box' }}>
        {props.renderRow(item, i)}
      </div>
    )
  }

  return (
    <div
      data-virtual-list="true"
      data-virtual-total={totalCount}
      data-virtual-start={start}
      data-virtual-end={end}
      className={props.className}
      style={{ height: viewportHeight, overflowY: 'auto', position: 'relative' }}
      onScroll={(event) => setScrollTop(event.currentTarget.scrollTop)}
    >
      <div style={{ height: totalHeight, position: 'relative' }}>
        <div style={{ transform: `translateY(${offsetY}px)`, willChange: 'transform' }}>
          {visibleItems}
        </div>
      </div>
    </div>
  )
}
