/**
 * Dev-only node value recorder (`part.runtime`). Records the live bound values of a rendered node
 * on `window.__partProps` for Studio inspection; production generated code never imports or calls
 * this module.
 */

/** Records the bound values a node rendered with so the Studio can inspect live data shapes. */
export function devRecord(node: string, values: Record<string, unknown>): void {
  if (typeof window === 'undefined') return
  /** Window host augmented with the dev prop inspection map. */
  const host = window as unknown as { __partProps?: Record<string, Record<string, unknown>> }
  host.__partProps ??= {}
  host.__partProps[node] = values
}
