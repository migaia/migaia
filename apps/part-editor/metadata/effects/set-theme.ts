/**
 * Applies and persists the editor color theme (`system` | `dark` | `light`) to `documentElement`
 * and `localStorage` so subsequent page loads match before first paint (zero FOUC).
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IStudioThemeMode } from '../stores/ui.ts'

/** Storage key shared with `pageHtml`'s pre-paint bootstrap script. */
const THEME_KEY = 'tianshu:editor-theme'

/** Resolves `system` against `prefers-color-scheme: dark`. */
export function resolveThemeMode(mode: IStudioThemeMode): 'dark' | 'light' {
  if (mode === 'dark' || mode === 'light') return mode
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'
  }
  return 'dark'
}

/** Applies `resolved` to `document.documentElement` immediately. */
export function applyThemeToDocument(resolved: 'dark' | 'light'): void {
  if (typeof document === 'undefined') return
  document.documentElement.dataset.theme = resolved
  document.documentElement.classList.toggle('dark', resolved === 'dark')
}

export default defineEffect({
  run: 'setTheme',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Updates `ui.themeMode`, `ui.resolvedTheme`, DOM theme attributes, and `localStorage`. */
export function setTheme(ctx: IProjectEffectContext<'set-theme'>): void {
  /** Requested theme mode from select event detail. */
  const raw: unknown = ctx.detail
  const mode: IStudioThemeMode =
    raw === 'dark' || raw === 'light' || raw === 'system' ? raw : 'system'
  /** Effective dark/light polarity. */
  const resolved = resolveThemeMode(mode)
  applyThemeToDocument(resolved)
  try {
    if (typeof localStorage !== 'undefined') localStorage.setItem(THEME_KEY, mode)
  } catch {
    // Ignore storage quota / private mode failures.
  }
  ctx.stores.ui.update((u) => ({ ...u, themeMode: mode, resolvedTheme: resolved }))
}
