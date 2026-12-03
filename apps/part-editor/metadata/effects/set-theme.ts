/**
 * Applies and persists the editor color theme (`system` | `dark` | `light`) via
 * `@migaia/part-plugin-dom` so subsequent page loads match before first paint (zero FOUC).
 */
import { defineEffect } from '@migaia/part-host'
import { applyThemeMode, resolveThemeMode, saveThemePreference } from '@migaia/part-plugin-dom'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IStudioThemeMode } from '../stores/ui.ts'

/** Storage key shared with `pageHtml`'s pre-paint bootstrap script. */
const THEME_KEY = 'tianshu:editor-theme'

export { resolveThemeMode }

/** Applies a resolved theme polarity to `document.documentElement` immediately. */
export function applyThemeToDocument(resolved: 'dark' | 'light'): void {
  applyThemeMode(resolved)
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
  /** Effective dark/light polarity persisted and applied to the document root. */
  const resolved = saveThemePreference(THEME_KEY, mode)
  ctx.stores.ui.update((u) => ({ ...u, themeMode: mode, resolvedTheme: resolved }))
}
