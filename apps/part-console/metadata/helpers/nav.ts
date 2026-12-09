/** Pure SPA navigation, last-tenant storage, and slug derivation helpers (`<= 50` lines). */
import { defineHelper } from '@migaia/part-host'
import { navigateRoute } from '@migaia/part-plugin-router/runtime'

const LAST_TENANT_KEY = 'tianshu:last-tenant'

/** Custom window event dispatched after programmatic SPA navigation to sync console stores. */
export const CONSOLE_NAVIGATE_EVENT = 'tianshu:navigate'

/** Valid lowercase slug matcher. */
export const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** Navigates within the SPA via the active router controller and notifies console route sync. */
export function navigateTo(path: string, options?: { readonly preserveStatus?: boolean }): void {
  if (typeof globalThis.window !== 'object') return
  const target = path.startsWith('/') ? path : `/${path}`
  if (globalThis.window.location.pathname + globalThis.window.location.search === target) return
  navigateRoute(target)
  queueMicrotask(() => {
    globalThis.window.dispatchEvent(
      new CustomEvent(CONSOLE_NAVIGATE_EVENT, {
        detail: { preserveStatus: options?.preserveStatus === true }
      })
    )
  })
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

/**
 * Organization the profile page issues and lists personal tokens in: the active one, else the last
 * one used (the profile route names none).
 */
export function accountTenant(session: Readonly<Record<string, unknown>>): string {
  return String(session.activeTenant ?? '') || readLastTenant()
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
