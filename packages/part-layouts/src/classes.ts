/** Class name helpers shared by the layout region parts. */

/**
 * Classes every layout region carries so it stays inside its grid cells: a grid item only shrinks
 * below its content with `min-h-0`/`min-w-0`, and content taller than the designed rows scrolls
 * inside the region instead of spilling over the regions below it.
 */
export const REGION_CELL_CLASS = 'min-h-0 min-w-0 overflow-auto'

/** Joins a fixed class list with optional extra classes passed by the generated page. */
export function joinClasses(base: string, extra: string | undefined): string {
  return extra === undefined || extra.length === 0 ? base : `${base} ${extra}`
}
