/** Pure SPA navigation, last-tenant storage, and slug derivation helpers (`<= 50` lines). */
import { defineHelper } from '@migaia/part-host'

const LAST_TENANT_KEY = 'tianshu:last-tenant'

/** Valid lowercase slug matcher. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Navigates within the SPA using History API and dispatches `popstate`. */
export function navigateTo(path: string): void {
  if (typeof globalThis.window !== 'object') return
  const target = path.startsWith('/') ? path : `/${path}`
  if (globalThis.window.location.pathname + globalThis.window.location.search === target) return
  globalThis.window.history.pushState(null, '', target)
  globalThis.window.dispatchEvent(new PopStateEvent('popstate'))
}

/** Saves or clears the last active tenant id (`''` removes the stored entry). */
export function saveLastTenant(tenantId: string): void {
  try {
    if (tenantId === '') {
      globalThis.localStorage?.removeItem(LAST_TENANT_KEY)
    } else {
      globalThis.localStorage?.setItem(LAST_TENANT_KEY, tenantId)
    }
  } catch {
    /* ignore private browsing */
  }
}

/** Reads the last active tenant id. */
export function readLastTenant(): string {
  try {
    return globalThis.localStorage?.getItem(LAST_TENANT_KEY) ?? ''
  } catch {
    return ''
  }
}

/** Derives a lowercase slug from any display title (ASCII or CJK). */
export function deriveSlugFromTitle(title: string, prefix: string): string {
  const ascii = title
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  if (ascii.length >= 2) return ascii.slice(0, 32)
  let hash = 0
  for (let i = 0; i < title.length; i += 1) hash = (hash * 31 + title.charCodeAt(i)) >>> 0
  return `${prefix}-${((hash % 9000) + 1000).toString(36)}`
}

export default defineHelper({})
