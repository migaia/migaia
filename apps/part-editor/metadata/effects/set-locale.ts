/**
 * Persists the editor UI locale (`en` | `zh`) via `@migaia/part-plugin-dom` and updates
 * `ui.locale`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { saveLocalePreference } from '@migaia/part-plugin-dom'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

/** Ordered storage keys persisting the chosen editor locale across reloads (synced with Console). */
const LOCALE_KEYS = ['tianshu:editor-locale', 'tianshu:locale'] as const

export default defineEffect({
  run: 'setLocale',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Updates `ui.locale`, persists it in `localStorage`, and syncs `<html lang>`. */
export function setLocale(ctx: IProjectEffectContext<'set-locale'>): void {
  /** Selected normalized UI locale. */
  const locale = normalizeUiLocale(ctx.detail)
  saveLocalePreference(locale, { storageKeys: LOCALE_KEYS })
  ctx.stores.ui.update((u) => ({ ...u, locale }))
}
