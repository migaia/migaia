/**
 * Locale detection, Web Storage persistence, and `Intl` formatting helpers
 * (`framework/shell/intl.ts`). All lookups and caches stay O(1) bounded without sorting growable
 * inputs.
 */
import { reportShellError, ShellErrorCode } from './error-code.ts'

/** Maximum cached `Intl` formatter instances per cache table before eviction. */
const MAX_FORMATTER_CACHE = 64

/** Bounded cache of `Intl.NumberFormat` instances keyed by locale and options. */
const numberFormatCache = new Map<string, Intl.NumberFormat>()

/** Bounded cache of `Intl.DateTimeFormat` instances keyed by locale and options. */
const dateFormatCache = new Map<string, Intl.DateTimeFormat>()

/** Extracts the base language subtag before any `-` or `_` separator (e.g. `'zh-CN'` -> `'zh'`). */
export function baseLocaleTag(locale: string): string {
  /** Index of first subtag delimiter. */
  const dash = locale.indexOf('-')
  /** Index of underscore delimiter when non-BCP47 tags are passed. */
  const under = locale.indexOf('_')
  /** Earliest delimiter index, or `-1` when none exists. */
  const split = dash >= 0 && under >= 0 ? Math.min(dash, under) : Math.max(dash, under)
  return split >= 0 ? locale.slice(0, split) : locale
}

/** Normalizes a locale tag to lowercase BCP-47 hyphen form for case-insensitive matching. */
function normalizeTag(tag: string): string {
  return tag.trim().replace(/_/g, '-').toLowerCase()
}

/** Builds O(1) lookup tables (exact and base language) for a `supported` locale list. */
function indexSupportedLocales(supported: readonly string[]): {
  readonly exact: Map<string, string>
  readonly byBase: Map<string, string>
} {
  /** Lowercased full tag to canonical supported locale. */
  const exact = new Map<string, string>()
  /** Lowercased base language tag to first matching supported locale. */
  const byBase = new Map<string, string>()
  for (const tag of supported) {
    /** Normalized full tag string. */
    const norm = normalizeTag(tag)
    if (!exact.has(norm)) exact.set(norm, tag)
    /** Normalized base language tag. */
    const base = baseLocaleTag(norm)
    if (!byBase.has(base)) byBase.set(base, tag)
  }
  return { exact, byBase }
}

/** Matches one candidate locale against indexed `supported` locales in O(1). */
function matchSupported(
  candidate: string,
  exact: Map<string, string>,
  byBase: Map<string, string>
): string | undefined {
  /** Normalized candidate locale tag. */
  const norm = normalizeTag(candidate)
  if (!norm) return undefined
  /** Exact canonical match when available. */
  const direct = exact.get(norm)
  if (direct !== undefined) return direct
  return byBase.get(baseLocaleTag(norm))
}

/**
 * Reads a persisted locale from `localStorage` if available, returning `undefined` on miss or
 * error.
 */
export function readPersistedLocale(persistKey: string): string | undefined {
  try {
    /** Host Web Storage reference when running in a browser-like environment. */
    const storage = globalThis.localStorage
    if (!storage) return undefined
    /** Stored locale string, if present. */
    const saved = storage.getItem(persistKey)
    return saved && saved.trim().length > 0 ? saved.trim() : undefined
  } catch (error) {
    reportShellError(
      ShellErrorCode.I18N_LOCALE_STORAGE_FAILED,
      `Failed to read locale key "${persistKey}"`,
      error
    )
    return undefined
  }
}

/** Persists `locale` to `localStorage` under `persistKey`, isolating storage errors. */
export function writePersistedLocale(persistKey: string, locale: string): void {
  try {
    /** Host Web Storage reference when running in a browser-like environment. */
    const storage = globalThis.localStorage
    if (!storage) return
    storage.setItem(persistKey, locale)
  } catch (error) {
    reportShellError(
      ShellErrorCode.I18N_LOCALE_STORAGE_FAILED,
      `Failed to persist locale key "${persistKey}"`,
      error
    )
  }
}

/**
 * Detects the best locale in order:
 *
 * 1. `localStorage[persistKey]` (when `persistKey` is provided)
 * 2. `navigator.languages` / `navigator.language`
 * 3. `defaultLocale` When `supported` is provided, resolves to the first matching supported locale.
 */
export function detectLocale(
  defaultLocale: string,
  supported?: readonly string[],
  persistKey?: string
): string {
  /** Ordered locale preference candidates. */
  const candidates: string[] = []
  if (persistKey !== undefined) {
    /** Previously persisted locale value. */
    const persisted = readPersistedLocale(persistKey)
    if (persisted !== undefined) candidates.push(persisted)
  }
  /** Browser navigator reference when present. */
  const nav = globalThis.navigator
  if (nav !== undefined) {
    if (Array.isArray(nav.languages)) {
      for (const lang of nav.languages) {
        if (typeof lang === 'string' && lang.trim().length > 0) candidates.push(lang.trim())
      }
    }
    if (typeof nav.language === 'string' && nav.language.trim().length > 0) {
      candidates.push(nav.language.trim())
    }
  }
  if (supported === undefined || supported.length === 0) {
    return candidates[0] ?? defaultLocale
  }
  const { exact, byBase } = indexSupportedLocales(supported)
  for (const candidate of candidates) {
    /** Matched canonical supported locale. */
    const matched = matchSupported(candidate, exact, byBase)
    if (matched !== undefined) return matched
  }
  return defaultLocale
}

/** Serializes `locale` and an `Intl` options object into a stable cache key. */
function buildFormatKey(locale: string, options?: object): string {
  return options === undefined ? locale : `${locale}\0${JSON.stringify(options)}`
}

/** Formats a numeric value using a cached `Intl.NumberFormat` instance. */
export function formatNumber(
  locale: string,
  value: number,
  options?: Intl.NumberFormatOptions
): string {
  try {
    /** Cache key combining locale and options. */
    const key = buildFormatKey(locale, options)
    /** Cached formatter instance, if present. */
    let formatter = numberFormatCache.get(key)
    if (formatter === undefined) {
      if (numberFormatCache.size >= MAX_FORMATTER_CACHE) numberFormatCache.clear()
      formatter = new Intl.NumberFormat(locale, options)
      numberFormatCache.set(key, formatter)
    }
    return formatter.format(value)
  } catch (error) {
    reportShellError(
      ShellErrorCode.I18N_FORMAT_FAILED,
      `Failed to format number for locale "${locale}"`,
      error
    )
    return String(value)
  }
}

/** Formats a currency amount using `Intl.NumberFormat` in currency style. */
export function formatCurrency(
  locale: string,
  value: number,
  currency: string,
  options?: Intl.NumberFormatOptions
): string {
  return formatNumber(locale, value, { ...options, style: 'currency', currency })
}

/**
 * Formats a Date, epoch timestamp, or ISO date string using a cached `Intl.DateTimeFormat`
 * instance.
 */
export function formatDate(
  locale: string,
  value: Date | number | string,
  options?: Intl.DateTimeFormatOptions
): string {
  /** Normalized Date instance to format. */
  const date = value instanceof Date ? value : new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  try {
    /** Cache key combining locale and options. */
    const key = buildFormatKey(locale, options)
    /** Cached formatter instance, if present. */
    let formatter = dateFormatCache.get(key)
    if (formatter === undefined) {
      if (dateFormatCache.size >= MAX_FORMATTER_CACHE) dateFormatCache.clear()
      formatter = new Intl.DateTimeFormat(locale, options)
      dateFormatCache.set(key, formatter)
    }
    return formatter.format(date)
  } catch (error) {
    reportShellError(
      ShellErrorCode.I18N_FORMAT_FAILED,
      `Failed to format date for locale "${locale}"`,
      error
    )
    return date.toISOString()
  }
}
