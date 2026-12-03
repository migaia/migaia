/** Console theme and locale preferences delegating to `@migaia/part-plugin-dom`. */
import { defineHelper } from '@migaia/part-host'
import {
  applyThemeMode as applyDomThemeMode,
  detectLocalePreference,
  readThemePreference as readDomThemePreference,
  resolveThemeMode,
  saveLocalePreference as saveDomLocalePreference,
  saveThemePreference as saveDomThemePreference,
  type IThemeMode
} from '@migaia/part-plugin-dom'
export { navigateTo, readLastTenant, saveLastTenant } from './nav.ts'

/** Supported console theme modes. */
export type ConsoleThemeMode = IThemeMode

/** Supported console UI locales. */
export type ConsoleLocale = 'zh' | 'en'

/** Canonical fallback UI locale for the console application. */
export const CONSOLE_DEFAULT_LOCALE: ConsoleLocale = 'zh'

/** Persisted `localStorage` key for console theme mode. */
const THEME_KEY = 'tianshu:theme'

/** Persisted `localStorage` key for console UI locale. */
const LOCALE_KEY = 'tianshu:locale'

/** Ordered supported console UI locales. */
const SUPPORTED_LOCALES: readonly ConsoleLocale[] = ['zh', 'en']

/** Resolves effective `'light' | 'dark'` theme for `mode`. */
export function resolveEffectiveTheme(mode: ConsoleThemeMode): 'light' | 'dark' {
  return resolveThemeMode(mode, 'dark')
}

/** Applies `mode` to `document.documentElement` (`data-theme` and `.dark` class). */
export function applyThemeMode(mode: ConsoleThemeMode): 'light' | 'dark' {
  return applyDomThemeMode(mode, { fallback: 'dark', syncDarkClass: true })
}

/** Reads the persisted global theme mode from `tianshu:theme` (default `'dark'`). */
export function readThemePreference(_userId?: string): ConsoleThemeMode {
  return readDomThemePreference(THEME_KEY, 'dark')
}

/** Persists `mode` to `tianshu:theme` and applies it to the document immediately. */
export function saveThemePreference(mode: ConsoleThemeMode, _userId?: string): void {
  saveDomThemePreference(THEME_KEY, mode, { fallback: 'dark', syncDarkClass: true })
}

/** Reads the persisted global console locale from `tianshu:locale` (default `'zh'`). */
export function readLocalePreference(_userId?: string): ConsoleLocale {
  return detectLocalePreference({
    supported: SUPPORTED_LOCALES,
    defaultLocale: CONSOLE_DEFAULT_LOCALE,
    storageKeys: [LOCALE_KEY],
    applyHtmlLang: false
  })
}

/** Persists `locale` to `tianshu:locale` and syncs `<html lang>`. */
export function saveLocalePreference(locale: ConsoleLocale, _userId?: string): void {
  saveDomLocalePreference(locale, { storageKeys: [LOCALE_KEY], applyHtmlLang: true })
}

export default defineHelper({})
