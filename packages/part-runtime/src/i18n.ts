/**
 * Reactive i18n message runtime (`I18nRuntime`) supporting namespace:key lookup, BCP-47 fallback
 * chain (e.g. `zh-CN` -> `zh` -> fallbackLocale), and `{arg}` interpolation.
 */

/** Message catalog map: `locale -> { key -> template }`. */
export type IMessageCatalogs = Readonly<Record<string, Readonly<Record<string, string>>>>

/** Builds the ordered locale fallback chain for a requested BCP-47 tag. */
function localeChain(locale: string, fallback: string): readonly string[] {
  /** Candidate locales in lookup order. */
  const chain: string[] = [locale]
  /** Hyphen position for base language extraction. */
  const dash = locale.indexOf('-')
  if (dash > 0) chain.push(locale.slice(0, dash))
  if (!chain.includes(fallback)) chain.push(fallback)
  return chain
}

/** Replaces `{key}` placeholders in `template` using `args`. */
function interpolate(template: string, args?: Readonly<Record<string, unknown>>): string {
  if (!args) return template
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (full, key: string) =>
    key in args ? String(args[key]) : full
  )
}

/** Reactive i18n runtime shared across generated page nodes. */
export class I18nRuntime {
  /** Registered namespaces mapped to their locale catalogs. */
  readonly #namespaces = new Map<string, IMessageCatalogs>()
  /** Subscribers notified when the active locale changes. */
  readonly #listeners = new Set<() => void>()
  /** Fallback locale tag. */
  readonly #fallbackLocale: string
  /** Currently active BCP-47 locale tag. */
  #locale: string

  /** Creates an i18n runtime with an initial/fallback locale. */
  constructor(defaultLocale = 'en', fallbackLocale = defaultLocale) {
    this.#locale = defaultLocale
    this.#fallbackLocale = fallbackLocale
  }

  /** Registers or replaces the catalogs for one namespace. */
  register(namespace: string, catalogs: IMessageCatalogs): void {
    this.#namespaces.set(namespace, catalogs)
  }

  /** Returns the currently active locale tag. */
  getLocale(): string {
    return this.#locale
  }

  /** Updates the active locale and notifies subscribers when changed. */
  setLocale(next: string): void {
    if (!next || next === this.#locale) return
    this.#locale = next
    for (const listener of this.#listeners) listener()
  }

  /** Translates `"namespace:key"` with optional `{arg}` interpolation and fallback lookup. */
  t(fullKey: string, args?: Readonly<Record<string, unknown>>): string {
    /** Separator index between namespace and key. */
    const sep = fullKey.indexOf(':')
    /** Resolved namespace name. */
    const ns = sep > 0 ? fullKey.slice(0, sep) : 'common'
    /** Key inside the namespace catalog. */
    const key = sep > 0 ? fullKey.slice(sep + 1) : fullKey
    /** Catalog map for the namespace. */
    const catalogs = this.#namespaces.get(ns)
    if (!catalogs) return fullKey
    for (const loc of localeChain(this.#locale, this.#fallbackLocale)) {
      /** Message template in this locale. */
      const msg = catalogs[loc]?.[key]
      if (msg !== undefined) return interpolate(msg, args)
    }
    return fullKey
  }

  /** Subscribes to locale changes and returns an unsubscribe function. */
  subscribe(listener: () => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}
