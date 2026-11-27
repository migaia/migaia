/** Pure theme and locale persistence helpers (`<= 68` lines). */
import { defineHelper } from '@migaia/part-host'
export { navigateTo, readLastTenant, saveLastTenant } from './nav.ts'

/** Supported console theme modes. */
export type ConsoleThemeMode = 'light' | 'dark' | 'system'

/** Supported console UI locales. */
export type ConsoleLocale = 'zh' | 'en'

const THEME_KEY = 'tianshu:theme'
const LOCALE_KEY = 'tianshu:locale'

function safeGet(key: string): string | null {
  try { return globalThis.localStorage?.getItem(key) ?? null } catch { return null }
}

function safeSet(key: string, value: string): void {
  try { globalThis.localStorage?.setItem(key, value) } catch { /* ignore */ }
}

/** Resolves effective `'light' | 'dark'` theme for `mode`. */
export function resolveEffectiveTheme(mode: ConsoleThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof globalThis.matchMedia === 'function') {
    return globalThis.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark'
  }
  return 'dark'
}

/** Applies `mode` to `document.documentElement` (`data-theme` and `.dark` class). */
export function applyThemeMode(mode: ConsoleThemeMode): 'light' | 'dark' {
  const effective = resolveEffectiveTheme(mode)
  if (typeof globalThis.document === 'object') {
    const root = globalThis.document.documentElement
    root.dataset.theme = effective
    root.classList.toggle('dark', effective === 'dark')
  }
  return effective
}

/** Reads the persisted theme mode (default `'dark'`). */
export function readThemePreference(userId?: string): ConsoleThemeMode {
  const raw = (userId ? safeGet(`${THEME_KEY}:${userId}`) : null) ?? safeGet(THEME_KEY)
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  return 'dark'
}

/** Persists `mode` and applies it to the document immediately. */
export function saveThemePreference(mode: ConsoleThemeMode, userId?: string): void {
  safeSet(THEME_KEY, mode)
  if (userId) safeSet(`${THEME_KEY}:${userId}`, mode)
  applyThemeMode(mode)
}

/** Reads the persisted console locale (default `'zh'`). */
export function readLocalePreference(userId?: string): ConsoleLocale {
  const raw = (userId ? safeGet(`${LOCALE_KEY}:${userId}`) : null) ?? safeGet(LOCALE_KEY)
  if (raw === 'en' || raw === 'zh') return raw
  if (typeof globalThis.navigator === 'object' && globalThis.navigator.language.toLowerCase().startsWith('en')) {
    return 'en'
  }
  return 'zh'
}

/** Persists `locale` and syncs `<html lang>`. */
export function saveLocalePreference(locale: ConsoleLocale, userId?: string): void {
  safeSet(LOCALE_KEY, locale)
  if (userId) safeSet(`${LOCALE_KEY}:${userId}`, locale)
  if (typeof globalThis.document === 'object') {
    globalThis.document.documentElement.lang = locale === 'en' ? 'en' : 'zh-CN'
  }
}

export default defineHelper({})
