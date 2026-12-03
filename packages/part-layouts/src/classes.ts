/** Class name helpers shared by the layout region parts. */

/** Joins a fixed class list with optional extra classes passed by the generated page. */
export function joinClasses(base: string, extra: string | undefined): string {
  return extra === undefined || extra.length === 0 ? base : `${base} ${extra}`
}
