/**
 * Declared helper unit (`defineHelper`): per-user theme (`light | dark | system`) and locale (`zh |
 * en`) persistence, zero-FOUC DOM application, and client-side SPA navigation.
 */
import { defineHelper } from '@migaia/part-host'

/** Supported console theme modes. */
export const ConsoleThemeMode = {
  light: 'light',
  dark: 'dark',
  system: 'system'
} as const

/** Theme mode key union. */
export type ConsoleThemeMode = keyof typeof ConsoleThemeMode

/** Supported console UI locales. */
export const ConsoleLocale = {
  zh: 'zh',
  en: 'en'
} as const

/** Locale key union. */
export type ConsoleLocale = keyof typeof ConsoleLocale

/** Storage key prefix for per-user theme preference. */
const THEME_PREFIX = 'part-console:theme:'

/** Storage key prefix for per-user locale preference. */
const LOCALE_PREFIX = 'part-console:locale:'

/** Storage key for last active theme (read synchronously before first paint). */
const LAST_THEME_KEY = 'part-console:theme:last'

/** Storage key for last active locale (read synchronously before first paint). */
const LAST_LOCALE_KEY = 'part-console:locale:last'

/** Storage key for last signed-in tenant id (used by 404 home button across full reloads). */
const LAST_TENANT_KEY = 'part-console:tenant:last'

/** Safely reads one `localStorage` entry without throwing in private/SSR contexts. */
function readStorage(key: string): string | undefined {
  if (typeof globalThis.localStorage === 'undefined') return undefined
  try {
    return globalThis.localStorage.getItem(key) ?? undefined
  } catch {
    return undefined
  }
}

/** Safely writes one `localStorage` entry without throwing in private/SSR contexts. */
function writeStorage(key: string, value: string): void {
  if (typeof globalThis.localStorage === 'undefined') return
  try {
    globalThis.localStorage.setItem(key, value)
  } catch {
    // Ignore storage quota or sandbox denials.
  }
}

/** Resolves whether `'system'` currently maps to dark mode in this browser. */
export function systemPrefersDark(): boolean {
  if (typeof globalThis.matchMedia !== 'function') return true
  return globalThis.matchMedia('(prefers-color-scheme: dark)').matches
}

/** Resolves effective `'dark' | 'light'` from a stored `ConsoleThemeMode`. */
export function resolveEffectiveTheme(mode: ConsoleThemeMode): 'dark' | 'light' {
  if (mode === 'light') return 'light'
  if (mode === 'dark') return 'dark'
  return systemPrefersDark() ? 'dark' : 'light'
}

/** Applies `mode` to `document.documentElement` immediately (`.dark` class + `data-theme`). */
export function applyThemeMode(mode: ConsoleThemeMode): 'dark' | 'light' {
  /** Resolved concrete palette. */
  const effective = resolveEffectiveTheme(mode)
  if (typeof globalThis.document !== 'undefined') {
    /** Document root element. */
    const root = globalThis.document.documentElement
    root.classList.toggle('dark', effective === 'dark')
    root.setAttribute('data-theme', effective)
    root.setAttribute('data-theme-mode', mode)
  }
  return effective
}

/** Detects initial theme mode for `userId` (per-user key -> last key -> `'dark'`). */
export function readThemePreference(userId = ''): ConsoleThemeMode {
  /** Candidate persisted value. */
  const raw =
    (userId !== '' ? readStorage(`${THEME_PREFIX}${userId}`) : undefined) ??
    readStorage(LAST_THEME_KEY)
  if (raw === 'light' || raw === 'dark' || raw === 'system') return raw
  return 'dark'
}

/** Persists `mode` for `userId` (and `:last` for pre-paint restore) and applies it immediately. */
export function saveThemePreference(mode: ConsoleThemeMode, userId = ''): 'dark' | 'light' {
  if (userId !== '') writeStorage(`${THEME_PREFIX}${userId}`, mode)
  writeStorage(LAST_THEME_KEY, mode)
  return applyThemeMode(mode)
}

/** Detects initial locale for `userId` (per-user key -> last key -> `navigator.language`). */
export function readLocalePreference(userId = ''): ConsoleLocale {
  /** Candidate persisted value. */
  const raw =
    (userId !== '' ? readStorage(`${LOCALE_PREFIX}${userId}`) : undefined) ??
    readStorage(LAST_LOCALE_KEY)
  if (raw === 'zh' || raw === 'en') return raw
  /** Browser language tag on first visit. */
  const navLang =
    typeof globalThis.navigator === 'object' ? (globalThis.navigator.language ?? '') : ''
  return navLang.toLowerCase().startsWith('en') ? 'en' : 'zh'
}

/** Persists `locale` for `userId` (and `:last` for pre-paint restore) and updates `<html lang>`. */
export function saveLocalePreference(locale: ConsoleLocale, userId = ''): void {
  if (userId !== '') writeStorage(`${LOCALE_PREFIX}${userId}`, locale)
  writeStorage(LAST_LOCALE_KEY, locale)
  if (typeof globalThis.document !== 'undefined') {
    globalThis.document.documentElement.setAttribute('lang', locale === 'zh' ? 'zh-CN' : 'en')
  }
}

/** Persists the active tenant id for post-reload home navigation (empty string clears it). */
export function saveLastTenant(tenant: string): void {
  writeStorage(LAST_TENANT_KEY, tenant)
}

/** Reads the last signed-in tenant id, or empty string when none is stored. */
export function readLastTenant(): string {
  return readStorage(LAST_TENANT_KEY) ?? ''
}

/** Navigates within the SPA without full reload so React Router updates immediately. */
export function navigateTo(path: string): void {
  if (typeof globalThis.window === 'undefined') return
  if (globalThis.window.location.pathname + globalThis.window.location.search === path) return
  globalThis.window.history.pushState(null, '', path)
  globalThis.window.dispatchEvent(new PopStateEvent('popstate'))
}

export default defineHelper({})
