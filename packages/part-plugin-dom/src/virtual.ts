/**
 * Pure O(1) DOM virtual scrolling window calculator (`virtual.ts`): Computes the mounted `[start,
 * end)` row window, pixel `offsetY`, and `totalHeight` from fixed `itemHeight`, `viewportHeight`,
 * `scrollTop`, and `overscan`.
 */

/** Input geometry for computing a virtualized list window. */
export type IVirtualWindowOptions = {
  readonly totalCount: number
  readonly itemHeight: number
  readonly viewportHeight: number
  readonly scrollTop: number
  readonly overscan?: number
}

/** Calculated visible window slice and spacer geometry. */
export type IVirtualWindow = {
  readonly start: number
  readonly end: number
  readonly visibleCount: number
  readonly offsetY: number
  readonly totalHeight: number
}

/**
 * Computes the inclusive `start` and exclusive `end` row indices, vertical `offsetY`, and
 * `totalHeight` for a fixed-height virtual list in O(1).
 */
export function computeVirtualWindow(options: IVirtualWindowOptions): IVirtualWindow {
  /** Clamped row height preventing division by zero or negative values. */
  const itemHeight = Math.max(1, options.itemHeight)
  /** Clamped total row count. */
  const totalCount = Math.max(0, Math.floor(options.totalCount))
  /** Effective viewport height at least one row tall. */
  const viewportHeight = Math.max(itemHeight, options.viewportHeight)
  /** Non-negative overscan row count rendered above and below the viewport. */
  const overscan = Math.max(0, Math.floor(options.overscan ?? 3))
  /** Non-negative clamped vertical scroll offset. */
  const scrollTop = Math.max(0, options.scrollTop)
  /** Total pixel height of the virtual scroll spacer. */
  const totalHeight = totalCount * itemHeight
  /** Index of the first row intersecting the viewport before overscan. */
  const firstVisible = Math.floor(scrollTop / itemHeight)
  /** Number of rows fitting in the visible viewport. */
  const visibleCount = Math.ceil(viewportHeight / itemHeight)
  /** Inclusive start index of the rendered window. */
  const start = Math.max(0, Math.min(totalCount, firstVisible - overscan))
  /** Exclusive end index of the rendered window. */
  const end = Math.min(totalCount, firstVisible + visibleCount + overscan)
  return {
    start,
    end,
    visibleCount,
    offsetY: start * itemHeight,
    totalHeight
  }
}
