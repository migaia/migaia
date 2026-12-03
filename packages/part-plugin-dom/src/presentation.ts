/**
 * Browser theme and locale presentation helpers (`@migaia/part-plugin-dom`): resolves `'system' |
 * 'light' | 'dark'` theme modes, applies `data-theme`, `.dark` class, and `<html lang>`, persists
 * preferences with coded error reporting (no silent catches), and binds reactive store-to-DOM
 * presentation sync.
 */
import { CoreErrorCode, coreErrorText, createCoreError, reportError } from '@migaia/part-runtime'
import {
  baseLocaleTag,
  readPersistedLocale,
  writePersistedLocale
} from '@migaia/part-runtime/shell'
import { watchMediaQuery } from './env.ts'

/** User-selectable theme preference mode including OS-following `'system'`. */
export type IThemeMode = 'light' | 'dark' | 'system'

/** Concrete resolved light/dark theme polarity applied to the document root. */
export type IResolvedTheme = 'light' | 'dark'

/** Options controlling `applyThemeMode`. */
export type IApplyThemeModeOptions = {
  /** Fallback polarity used when `mode === 'system'` and `matchMedia` is unavailable (`'dark'`). */
  readonly fallback?: IResolvedTheme
  /** When true (default), toggles the `.dark` class on `document.documentElement`. */
  readonly syncDarkClass?: boolean
}

/** Options controlling `saveThemePreference`. */
export type ISaveThemePreferenceOptions = IApplyThemeModeOptions & {
  /** When true (default), applies the saved mode to `document.documentElement` immediately. */
  readonly apply?: boolean
}

/** Options controlling `detectLocalePreference`. */
export type ILocalePreferenceOptions<T extends string> = {
  /** Ordered list of locale tags supported by the application. */
  readonly supported: readonly T[]
  /** Fallback locale returned when query, storage, and navigator yield no supported match. */
  readonly defaultLocale: T
  /** Optional URL query parameter name checked first (for example `'lang'`). */
  readonly queryParam?: string
  /** Optional ordered `localStorage` keys inspected (and written when persisting overrides). */
  readonly storageKeys?: readonly string[]
  /** When true (default), writes a valid `queryParam` override into `storageKeys`. */
  readonly persistQueryOverride?: boolean
  /** When true (default), consults `navigator.language` before falling back to `defaultLocale`. */
  readonly useNavigator?: boolean
  /** When true (default), updates `document.documentElement.lang` to match the resolved locale. */
  readonly applyHtmlLang?: boolean
  /** Optional map translating short locale tags to BCP-47 `<html lang>` values. */
  readonly langMap?: Readonly<Record<string, string>>
}

/** Options controlling `saveLocalePreference`. */
export type ISaveLocalePreferenceOptions = {
  /** Optional `localStorage` keys updated with the chosen locale. */
  readonly storageKeys?: readonly string[]
  /** When true (default), updates `document.documentElement.lang` immediately. */
  readonly applyHtmlLang?: boolean
  /** Optional map translating short locale tags to BCP-47 `<html lang>` values. */
  readonly langMap?: Readonly<Record<string, string>>
}

/** Effective presentation snapshot emitted by `bindPresentationSync`. */
export type IPresentationState = {
  /** Active normalized locale string. */
  readonly locale: string
  /** Active configured theme mode (`'light' | 'dark' | 'system'`). */
  readonly themeMode: IThemeMode
  /** Concrete resolved theme polarity applied to the DOM (`'light' | 'dark'`). */
  readonly resolvedTheme: IResolvedTheme
}

/** Options controlling `bindPresentationSync`. */
export type IPresentationSyncOptions = {
  /** Reads the current desired locale from application state. */
  readonly readLocale: () => string
  /** Reads the current desired theme mode from application state. */
  readonly readTheme: () => IThemeMode
  /** Subscribes a listener invoked whenever locale or theme state may have changed. */
  readonly subscribe: (listener: () => void) => () => void
  /** Optional i18n runtime handle synchronized via `setLocale(locale)`. */
  readonly i18n?: { readonly setLocale: (locale: string) => void }
  /** Fallback polarity when `themeMode === 'system'` outside a browser (`'dark'`). */
  readonly fallbackTheme?: IResolvedTheme
  /** When true (default), toggles `.dark` class alongside `data-theme`. */
  readonly syncDarkClass?: boolean
  /** Optional map translating short locale tags to BCP-47 `<html lang>` values. */
  readonly langMap?: Readonly<Record<string, string>>
  /** Optional callback invoked after presentation updates are applied. */
  readonly onChange?: (state: IPresentationState) => void
}

/** Default BCP-47 `<html lang>` mapping for short language tags. */
const DEFAULT_HTML_LANG_MAP: Readonly<Record<string, string>> = {
  zh: 'zh-CN',
  en: 'en'
}

/** Media query detecting OS dark color scheme preference. */
const PREFERS_DARK_QUERY = '(prefers-color-scheme: dark)'

/** Returns true when `raw` is a valid `IThemeMode` literal. */
function isThemeMode(raw: unknown): raw is IThemeMode {
  return raw === 'light' || raw === 'dark' || raw === 'system'
}

/** Reads a string value from `localStorage` under `key`, reporting coded errors on access failure. */
function readThemeStorage(key: string): string | null {
  if (typeof globalThis.localStorage === 'undefined') return null
  try {
    return globalThis.localStorage.getItem(key)
  } catch (error) {
    reportError(
      createCoreError(CoreErrorCode.STATE_PERSIST_INVALID, coreErrorText.persistInvalid(key), error)
    )
    return null
  }
}

/** Writes a string value to `localStorage` under `key`, reporting coded errors on write failure. */
function writeThemeStorage(key: string, value: string): void {
  if (typeof globalThis.localStorage === 'undefined') return
  try {
    globalThis.localStorage.setItem(key, value)
  } catch (error) {
    reportError(
      createCoreError(
        CoreErrorCode.STATE_PERSIST_WRITE_FAILED,
        coreErrorText.persistWriteFailed(key),
        error
      )
    )
  }
}

/** Resolves `'light' | 'dark' | 'system'` to concrete `'light' | 'dark'` polarity. */
export function resolveThemeMode(
  mode: IThemeMode,
  fallback: IResolvedTheme = 'dark'
): IResolvedTheme {
  if (mode === 'light' || mode === 'dark') return mode
  if (typeof globalThis.matchMedia === 'function') {
    return globalThis.matchMedia(PREFERS_DARK_QUERY).matches ? 'dark' : 'light'
  }
  return fallback
}

/**
 * Resolves `mode` and applies it to `document.documentElement` (`dataset.theme` and optional
 * `.dark` class), returning the applied concrete polarity.
 */
export function applyThemeMode(
  mode: IThemeMode,
  options: IApplyThemeModeOptions = {}
): IResolvedTheme {
  /** Resolved concrete polarity for `mode`. */
  const effective = resolveThemeMode(mode, options.fallback ?? 'dark')
  if (typeof document !== 'undefined' && document.documentElement !== null) {
    /** Document root element receiving `data-theme` and `.dark`. */
    const root = document.documentElement
    root.dataset.theme = effective
    if (options.syncDarkClass !== false) {
      root.classList.toggle('dark', effective === 'dark')
    }
  }
  return effective
}

/** Reads a persisted `IThemeMode` from `localStorage[storageKey]`, returning `defaultMode` on miss. */
export function readThemePreference(
  storageKey: string,
  defaultMode: IThemeMode = 'dark'
): IThemeMode {
  /** Raw persisted string read from Web Storage. */
  const raw = readThemeStorage(storageKey)
  return isThemeMode(raw) ? raw : defaultMode
}

/** Persists `mode` to `localStorage[storageKey]` and optionally applies it to the DOM immediately. */
export function saveThemePreference(
  storageKey: string,
  mode: IThemeMode,
  options: ISaveThemePreferenceOptions = {}
): IResolvedTheme {
  writeThemeStorage(storageKey, mode)
  if (options.apply === false) {
    return resolveThemeMode(mode, options.fallback ?? 'dark')
  }
  return applyThemeMode(mode, options)
}

/** Resolves and applies `<html lang="...">` for `locale`, returning the applied BCP-47 tag. */
export function applyDocumentLang(
  locale: string,
  langMap: Readonly<Record<string, string>> = DEFAULT_HTML_LANG_MAP
): string {
  /** Mapped BCP-47 language tag applied to `<html lang>`. */
  const resolved = langMap[locale] ?? locale
  if (typeof document !== 'undefined' && document.documentElement !== null) {
    if (document.documentElement.lang !== resolved) {
      document.documentElement.lang = resolved
    }
  }
  return resolved
}

/** Matches a raw candidate tag against `supported` by exact lowercase or base language in O(n). */
function matchSupportedLocale<T extends string>(
  raw: string | null | undefined,
  supported: readonly T[]
): T | undefined {
  if (typeof raw !== 'string') return undefined
  /** Trimmed lowercase candidate tag. */
  const normalized = raw.trim().replaceAll('_', '-').toLowerCase()
  if (normalized.length === 0) return undefined
  /** Base language subtag of `normalized`. */
  const base = baseLocaleTag(normalized)
  /** First base-language match encountered while scanning for an exact match. */
  let baseHit: T | undefined
  for (const tag of supported) {
    /** Normalized lowercase supported tag. */
    const normTag = tag.toLowerCase()
    if (normTag === normalized) return tag
    if (baseHit === undefined && baseLocaleTag(normTag) === base) {
      baseHit = tag
    }
  }
  return baseHit
}

/**
 * Detects initial locale in priority order: URL `queryParam` -> ordered `storageKeys` ->
 * `navigator.language` -> `defaultLocale`. Optionally persists query overrides and sets `<html
 * lang>`.
 */
export function detectLocalePreference<T extends string>(options: ILocalePreferenceOptions<T>): T {
  /** Resolved locale chosen from query, storage, navigator, or default. */
  let resolved: T | undefined
  if (
    options.queryParam !== undefined &&
    typeof window !== 'undefined' &&
    window.location?.search
  ) {
    /** Raw query parameter string from `window.location.search`. */
    const rawParam = new URLSearchParams(window.location.search).get(options.queryParam)
    /** Supported locale matched from the URL query parameter. */
    const fromQuery = matchSupportedLocale(rawParam, options.supported)
    if (fromQuery !== undefined) {
      resolved = fromQuery
      if (options.persistQueryOverride !== false) {
        for (const key of options.storageKeys ?? []) {
          writePersistedLocale(key, fromQuery)
        }
      }
    }
  }
  if (resolved === undefined) {
    for (const key of options.storageKeys ?? []) {
      /** Saved locale read from `localStorage[key]`. */
      const saved = readPersistedLocale(key)
      /** Supported locale matched from persisted storage. */
      const matched = matchSupportedLocale(saved, options.supported)
      if (matched !== undefined) {
        resolved = matched
        break
      }
    }
  }
  if (
    resolved === undefined &&
    options.useNavigator !== false &&
    typeof navigator !== 'undefined'
  ) {
    resolved = matchSupportedLocale(navigator.language, options.supported)
  }
  /** Final locale falling back to `defaultLocale`. */
  const finalLocale = resolved ?? options.defaultLocale
  if (options.applyHtmlLang !== false) {
    applyDocumentLang(finalLocale, options.langMap)
  }
  return finalLocale
}

/** Persists `locale` to configured `storageKeys` and optionally syncs `<html lang>`. */
export function saveLocalePreference(
  locale: string,
  options: ISaveLocalePreferenceOptions = {}
): void {
  for (const key of options.storageKeys ?? []) {
    writePersistedLocale(key, locale)
  }
  if (options.applyHtmlLang !== false) {
    applyDocumentLang(locale, options.langMap)
  }
}

/**
 * Stateful presentation controller keeping `i18n`, `<html lang>`, `data-theme`, `.dark`, and OS
 * `prefers-color-scheme` synchronized with an application state source.
 */
class PresentationSyncController {
  /** Configuration callbacks and sinks. */
  readonly #options: IPresentationSyncOptions
  /** Last applied locale string for change deduplication. */
  #lastLocale = ''
  /** Last applied theme mode for change deduplication. */
  #lastThemeMode: IThemeMode | '' = ''
  /** Last applied resolved polarity for change deduplication. */
  #lastResolvedTheme: IResolvedTheme | '' = ''
  /** Active store/source unsubscribe callback. */
  #stopStore: (() => void) | undefined
  /** Active OS `prefers-color-scheme` media-query watcher disposer. */
  #stopMedia: (() => void) | undefined

  /** Initializes and activates presentation synchronization immediately. */
  constructor(options: IPresentationSyncOptions) {
    this.#options = options
    this.#sync()
    this.#stopStore = options.subscribe(this.#sync)
    this.#stopMedia = watchMediaQuery(PREFERS_DARK_QUERY, this.#onSystemColorChange)
  }

  /** Re-evaluates system polarity when `themeMode === 'system'` and OS appearance changes. */
  #onSystemColorChange = (): void => {
    if (this.#options.readTheme() === 'system') this.#sync()
  }

  /** Synchronizes locale, `<html lang>`, and DOM theme attributes whenever values diverge. */
  #sync = (): void => {
    /** Active locale read from application state. */
    const locale = this.#options.readLocale()
    /** Active theme mode read from application state. */
    const rawTheme = this.#options.readTheme()
    const themeMode: IThemeMode = isThemeMode(rawTheme) ? rawTheme : 'dark'
    /** Current DOM `data-theme` attribute checked to heal missing root theme attributes. */
    const currentDomTheme =
      typeof document !== 'undefined' && document.documentElement !== null
        ? (document.documentElement.dataset.theme ?? '')
        : ''
    /** Resolved light/dark polarity for `themeMode`. */
    const resolvedTheme = resolveThemeMode(themeMode, this.#options.fallbackTheme ?? 'dark')
    /** Tracks whether locale or theme actually changed during this sync pass. */
    let changed = false

    if (locale !== this.#lastLocale) {
      this.#lastLocale = locale
      this.#options.i18n?.setLocale(locale)
      applyDocumentLang(locale, this.#options.langMap)
      changed = true
    }

    if (
      themeMode !== this.#lastThemeMode ||
      resolvedTheme !== this.#lastResolvedTheme ||
      currentDomTheme !== resolvedTheme
    ) {
      this.#lastThemeMode = themeMode
      this.#lastResolvedTheme = resolvedTheme
      applyThemeMode(themeMode, {
        fallback: this.#options.fallbackTheme,
        syncDarkClass: this.#options.syncDarkClass
      })
      changed = true
    }

    if (changed) {
      this.#options.onChange?.({ locale, themeMode, resolvedTheme })
    }
  }

  /** Detaches store and media-query listeners (idempotent). */
  dispose = (): void => {
    this.#stopStore?.()
    this.#stopStore = undefined
    this.#stopMedia?.()
    this.#stopMedia = undefined
  }
}

/**
 * Synchronizes application locale (`i18n` + `<html lang>`) and theme mode (`data-theme` + `.dark`
 *
 * - OS `prefers-color-scheme`) from a subscribable state source. Returns an idempotent disposer.
 */
export function bindPresentationSync(options: IPresentationSyncOptions): () => void {
  return new PresentationSyncController(options).dispose
}
