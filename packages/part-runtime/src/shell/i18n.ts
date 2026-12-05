/**
 * Shell runtime i18n engine (`framework/shell/i18n.ts`): Reactive locale store with `requested ->
 * baseLanguage -> defaultLocale -> key` fallback chain, lazy catalog loading, locale detection &
 * persistence, `Intl` formatters, and coded error mapping.
 */
import { reportShellError, ShellErrorCode } from './error-code.ts'
import {
  baseLocaleTag,
  detectLocale,
  formatCurrency,
  formatDate,
  formatNumber,
  readPersistedLocale,
  writePersistedLocale
} from './intl.ts'

/** Message catalog tree: `namespace -> locale -> key -> template`. */
export type II18nCatalogs = Readonly<
  Record<string, Readonly<Record<string, Readonly<Record<string, string>>>>>
>

/** Lazy loader returning a flat `key -> template` message map for one `(namespace, locale)` pair. */
export type II18nLazyLoader = () => Promise<Readonly<Record<string, string>>>

/** Optional configuration accepted by `I18nRuntime`. */
export type II18nOptions = {
  /** `localStorage` key used to persist and restore the chosen locale. */
  readonly persistKey?: string
}

/** Extracted fields used when localizing an unknown thrown error. */
type IErrorFields = {
  readonly code?: string
  readonly source?: string
  readonly message: string
  readonly args?: Readonly<Record<string, unknown>>
}

/** Replaces `{name}` placeholders in `template` using values from `args`. */
function interpolateTemplate(template: string, args: Readonly<Record<string, unknown>>): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (_, k) => String(args[k] ?? ''))
}

/** Extracts optional `messageArgs` or `params` record attached to a coded error object. */
function extractErrorArgs(
  rec: Readonly<Record<string, unknown>>
): Readonly<Record<string, unknown>> | undefined {
  /** Explicit `messageArgs` or `params` payload carried by the error. */
  const raw = rec.messageArgs ?? rec.params
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) {
    return raw as Readonly<Record<string, unknown>>
  }
  return undefined
}

/** Extracts `code`, `source`, optional `messageArgs`/`params`, and fallback `message`. */
function extractErrorFields(error: unknown): IErrorFields {
  if (error instanceof Error) {
    /** Record view over Error to inspect optional coded fields. */
    const rec = error as unknown as Readonly<Record<string, unknown>>
    return {
      code: typeof rec.code === 'string' ? rec.code : undefined,
      source: typeof rec.source === 'string' ? rec.source : undefined,
      message: error.message || error.name,
      args: extractErrorArgs(rec)
    }
  }
  if (typeof error === 'object' && error !== null) {
    /** Record view over plain error-like object. */
    const rec = error as Readonly<Record<string, unknown>>
    return {
      code: typeof rec.code === 'string' ? rec.code : undefined,
      source: typeof rec.source === 'string' ? rec.source : undefined,
      message: typeof rec.message === 'string' ? rec.message : String(error),
      args: extractErrorArgs(rec)
    }
  }
  return { message: String(error) }
}

/** Creates an unsubscribe callback bound to a listener set without nested closures in class fields. */
function createUnsubscribe(listeners: Set<() => void>, listener: () => void): () => void {
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Indexes the initial catalogs by namespace and locale. Message records are kept by reference, not
 * copied: the runtime never writes into a record (a lazy load builds a new one), so boot costs
 * nothing per message.
 */
function indexInitialCatalogs(
  catalogs: II18nCatalogs
): Map<string, Map<string, Readonly<Record<string, string>>>> {
  /** Mutable namespace -> locale -> messages map. */
  const out = new Map<string, Map<string, Readonly<Record<string, string>>>>()
  for (const [ns, locales] of Object.entries(catalogs)) {
    /** Locale map for `ns`. */
    const localeMap = new Map<string, Readonly<Record<string, string>>>()
    for (const [locale, messages] of Object.entries(locales)) localeMap.set(locale, messages)
    out.set(ns, localeMap)
  }
  return out
}

/** Reads an explicit `?lang=` URL query override when present and supported by `catalogs`. */
function readUrlLocaleOverride(catalogs: II18nCatalogs): string | undefined {
  if (typeof window === 'undefined' || !window.location?.search) return undefined
  const param = new URLSearchParams(window.location.search).get('lang')?.trim()
  if (!param) return undefined
  for (const nsMap of Object.values(catalogs)) {
    if (Object.hasOwn(nsMap, param)) return param
  }
  return undefined
}

/**
 * Reactive i18n runtime with O(1) fallback chain, lazy catalogs, `Intl` formatters, and coded error
 * localization.
 */
export class I18nRuntime {
  /** Currently active locale code. */
  #locale: string
  /** Fallback default locale code. */
  readonly #defaultLocale: string
  /** Base language tag of `#defaultLocale`. */
  readonly #defaultBase: string
  /** Optional `localStorage` key for persisting active locale. */
  readonly #persistKey: string | undefined
  /** Active message catalogs indexed by `namespace -> locale -> key -> template`. */
  readonly #catalogs: Map<string, Map<string, Readonly<Record<string, string>>>>
  /** Registered lazy catalog loaders indexed by `locale -> namespace -> loader`. */
  readonly #lazyLoaders = new Map<string, Map<string, II18nLazyLoader>>()
  /** Completed lazy `(locale, namespace)` keys. */
  readonly #loadedLazy = new Set<string>()
  /** In-flight lazy load promises keyed by `${locale}\0${ns}`. */
  readonly #inflightLazy = new Map<string, Promise<void>>()
  /** Localized error messages indexed by `locale -> errorCode -> template`. */
  readonly #errorMessages = new Map<string, Record<string, string>>()
  /** Subscribers notified whenever locale, lazy catalogs, or error messages change. */
  readonly #listeners = new Set<() => void>()
  /** Monotonic revision incremented on every locale, catalog, or error-table change. */
  #version = 0

  /** Creates an i18n runtime over precompiled catalogs with optional locale persistence. */
  constructor(defaultLocale: string, catalogs: II18nCatalogs = {}, options?: II18nOptions) {
    this.#defaultLocale = defaultLocale
    this.#defaultBase = baseLocaleTag(defaultLocale)
    this.#persistKey = options?.persistKey
    this.#catalogs = indexInitialCatalogs(catalogs)
    /** Explicit `?lang=` override when the catalog supports that locale. */
    const urlLocale = readUrlLocaleOverride(catalogs)
    /** Restored persisted locale when `persistKey` is configured and non-empty. */
    const persisted =
      this.#persistKey !== undefined ? readPersistedLocale(this.#persistKey) : undefined
    this.#locale = urlLocale ?? persisted ?? defaultLocale
  }

  /** Returns the active locale code. */
  getLocale = (): string => this.#locale

  /**
   * Returns a monotonic revision token changing on locale switch, lazy catalog load, or message
   * updates.
   */
  getVersion = (): number => this.#version

  /** Switches active locale, persists when configured, and notifies subscribers on change. */
  setLocale(next: string): void {
    if (!next || next === this.#locale) return
    this.#locale = next
    if (this.#persistKey !== undefined) writePersistedLocale(this.#persistKey, next)
    this.#notify()
  }

  /**
   * Replaces all locale message maps for namespace `ns` in place and notifies subscribers so
   * reactive consumers (such as `useT(i18n)`) re-render immediately without losing active locale.
   */
  replaceNamespaceCatalog(
    ns: string,
    locales: Readonly<Record<string, Readonly<Record<string, string>>>>
  ): void {
    /** Fresh mutable locale table for `ns`. */
    const localeMap = new Map<string, Readonly<Record<string, string>>>()
    for (const [locale, messages] of Object.entries(locales)) {
      localeMap.set(locale, { ...messages })
    }
    this.#catalogs.set(ns, localeMap)
    this.#notify()
  }

  /**
   * Detects preferred locale from persisted storage, `navigator.languages`, `navigator.language`,
   * or `defaultLocale`.
   */
  detect(supported?: readonly string[]): string {
    return detectLocale(this.#defaultLocale, supported, this.#persistKey)
  }

  /** Registers an async lazy message catalog loader for `(ns, locale)`. */
  registerLazy(ns: string, locale: string, loader: II18nLazyLoader): void {
    /** Namespace loader map for `locale`. */
    let byNs = this.#lazyLoaders.get(locale)
    if (byNs === undefined) {
      byNs = new Map<string, II18nLazyLoader>()
      this.#lazyLoaders.set(locale, byNs)
    }
    byNs.set(ns, loader)
    this.#loadedLazy.delete(`${locale}\0${ns}`)
  }

  /** Loads all registered lazy catalogs for `locale` (and its base language when distinct). */
  async loadLocale(locale: string): Promise<void> {
    /** Base language tag for `locale`. */
    const base = baseLocaleTag(locale)
    /** Bounded list of 1 or 2 locale tags to load. */
    const targets = base !== locale ? [locale, base] : [locale]
    /** Active load promises to await together. */
    const tasks: Promise<void>[] = []
    for (const target of targets) {
      /** Registered loaders for `target`. */
      const byNs = this.#lazyLoaders.get(target)
      if (byNs === undefined) continue
      for (const [ns, loader] of byNs) {
        tasks.push(this.#loadOneLazy(target, ns, loader))
      }
    }
    if (tasks.length > 0) await Promise.all(tasks)
  }

  /** Registers or merges localized error templates keyed by semantic `error.code` for `locale`. */
  registerErrorMessages(locale: string, map: Readonly<Record<string, string>>): void {
    /** Existing error message map for `locale`, if any. */
    const existing = this.#errorMessages.get(locale)
    if (existing !== undefined) {
      Object.assign(existing, map)
    } else {
      this.#errorMessages.set(locale, { ...map })
    }
    this.#notify()
  }

  /**
   * Formats a coded or plain error using registered localized error messages along the O(1)
   * fallback chain (`source:code` preferred over bare `code`), interpolating
   * `messageArgs`/`params`.
   */
  formatError = (error: unknown): string => {
    /** Extracted code, source, messageArgs, and fallback message. */
    const fields = extractErrorFields(error)
    if (fields.code === undefined) return fields.message
    /** Qualified `(source, code)` lookup key when `source` is present. */
    const qualifiedKey = fields.source !== undefined ? `${fields.source}:${fields.code}` : undefined
    /** Base language tag of the active locale. */
    const base = baseLocaleTag(this.#locale)
    /** Fixed 4-element fallback chain: active locale, its base, default locale, default base. */
    const chain = [this.#locale, base, this.#defaultLocale, this.#defaultBase] as const
    /** Resolved localized template along the fallback chain. */
    let template: string | undefined
    for (const tag of chain) {
      /** Registered error message table for `tag`. */
      const map = this.#errorMessages.get(tag)
      if (map === undefined) continue
      if (qualifiedKey !== undefined && map[qualifiedKey] !== undefined) {
        template = map[qualifiedKey]
        break
      }
      if (map[fields.code] !== undefined) {
        template = map[fields.code]
        break
      }
    }
    if (template === undefined) return fields.message
    /** Interpolation context combining error metadata and optional `messageArgs`/`params`. */
    const templateArgs: Readonly<Record<string, unknown>> =
      fields.args === undefined ? fields : { ...fields, ...fields.args }
    return interpolateTemplate(template, templateArgs)
  }

  /** Resolves `ns:key` along `locale -> baseLanguage -> defaultLocale -> key` in O(1) bounded steps. */
  t = (fullKey: string, args?: Readonly<Record<string, unknown>>): string => {
    /** Index of optional namespace delimiter. */
    const colon = fullKey.indexOf(':')
    /** Namespace segment (defaults to `'common'`). */
    const ns = colon >= 0 ? fullKey.slice(0, colon) : 'common'
    /** Message key segment within the namespace. */
    const key = colon >= 0 ? fullKey.slice(colon + 1) : fullKey
    /** Locale map for the resolved namespace. */
    const nsCatalog = this.#catalogs.get(ns)
    /** Base language tag before any region suffix (e.g. `'zh'` from `'zh-CN'`). */
    const base = baseLocaleTag(this.#locale)
    /** Resolved message template string. */
    const template =
      nsCatalog?.get(this.#locale)?.[key] ??
      nsCatalog?.get(base)?.[key] ??
      nsCatalog?.get(this.#defaultLocale)?.[key] ??
      nsCatalog?.get(this.#defaultBase)?.[key] ??
      fullKey
    return args === undefined ? template : interpolateTemplate(template, args)
  }

  /** Formats a number for the active locale via `Intl.NumberFormat`. */
  formatNumber = (value: number, options?: Intl.NumberFormatOptions): string =>
    formatNumber(this.#locale, value, options)

  /** Formats a date or timestamp for the active locale via `Intl.DateTimeFormat`. */
  formatDate = (value: Date | number | string, options?: Intl.DateTimeFormatOptions): string =>
    formatDate(this.#locale, value, options)

  /** Formats a currency amount for the active locale via `Intl.NumberFormat`. */
  formatCurrency = (value: number, currency: string, options?: Intl.NumberFormatOptions): string =>
    formatCurrency(this.#locale, value, currency, options)

  /** Subscribes a listener to locale and catalog updates; returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return createUnsubscribe(this.#listeners, listener)
  }

  /** Loads and caches one lazy `(locale, ns)` catalog, deduplicating concurrent requests. */
  #loadOneLazy(locale: string, ns: string, loader: II18nLazyLoader): Promise<void> {
    /** Cache key identifying `(locale, ns)`. */
    const key = `${locale}\0${ns}`
    if (this.#loadedLazy.has(key)) return Promise.resolve()
    /** Existing in-flight load promise, if any. */
    const inflight = this.#inflightLazy.get(key)
    if (inflight !== undefined) return inflight
    /** Promise wrapping the loader call and catalog merge. */
    const task = this.#runLazyLoader(locale, ns, key, loader)
    this.#inflightLazy.set(key, task)
    return task
  }

  /** Executes a lazy loader, merges its messages into `#catalogs`, and reports coded failures. */
  async #runLazyLoader(
    locale: string,
    ns: string,
    key: string,
    loader: II18nLazyLoader
  ): Promise<void> {
    try {
      /** Loaded message entries for `(ns, locale)`. */
      const messages = await loader()
      /** Locale map for `ns`. */
      let nsMap = this.#catalogs.get(ns)
      if (nsMap === undefined) {
        nsMap = new Map<string, Readonly<Record<string, string>>>()
        this.#catalogs.set(ns, nsMap)
      }
      // A new record: the existing one may be the app's own catalog object.
      nsMap.set(locale, { ...nsMap.get(locale), ...messages })
      this.#loadedLazy.add(key)
      this.#notify()
    } catch (error) {
      throw reportShellError(
        ShellErrorCode.I18N_LAZY_LOAD_FAILED,
        `Failed to lazy-load i18n catalog "${ns}" for locale "${locale}"`,
        error
      )
    } finally {
      this.#inflightLazy.delete(key)
    }
  }

  /** Notifies all subscribed listeners after state transitions. */
  #notify(): void {
    this.#version += 1
    for (const listener of this.#listeners) listener()
  }
}
