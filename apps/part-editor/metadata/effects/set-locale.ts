/**
 * Persists the editor UI locale (`en` | `zh`) to `localStorage` and updates `ui.locale`.
 */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'

/** Storage key persisting the chosen editor locale across reloads. */
const LOCALE_KEY = 'tianshu:editor-locale'
const HTML_LANG: Readonly<Record<'en' | 'zh', string>> = { en: 'en', zh: 'zh-CN' }

export default defineEffect({
  run: 'setLocale',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Updates `ui.locale` and persists it in `localStorage`. */
export function setLocale(ctx: IProjectEffectContext<'set-locale'>): void {
  /** Selected locale code. */
  const locale: 'en' | 'zh' = (ctx.detail as unknown) === 'zh' ? 'zh' : 'en'
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(LOCALE_KEY, locale)
      localStorage.setItem('tianshu:locale', locale)
    }
  } catch {
    // Ignore storage quota / private mode failures.
  }
  if (typeof document !== 'undefined') {
    document.documentElement.lang = HTML_LANG[locale]
  }
  ctx.stores.ui.update((u) => ({ ...u, locale }))
}
