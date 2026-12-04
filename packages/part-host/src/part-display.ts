/**
 * Canonical localized display-metadata resolver (`@migaia/part-host`): single source of truth for
 * resolving `{ label, description, category }` of any part per locale (`zh` / `en`) from its own
 * definition (`editor.title`, `editor.description`, `editor.category`, `title`, `description`,
 * `category`) and optional plugin/project message catalogs.
 *
 * Pure and browser-safe (zero Node.js imports) so Editor, Console Map, Material Center, and Catalog
 * share one resolver instead of duplicating per-app label tables.
 */

import type { ILocalizedText } from './define.ts'

export type { ILocalizedText }

/** Declarative element node used by `editor.preview` for children or sibling decorations. */
export type IPartPreviewElement = {
  readonly tag: 'div' | 'span' | 'thead' | 'tbody' | 'tr' | 'th' | 'td'
  readonly className?: string
  readonly text?: ILocalizedText
  readonly children?: readonly IPartPreviewChild[]
}

/** Declarative child node used by `editor.preview.children` / `before` / `after`. */
export type IPartPreviewChild = ILocalizedText | IPartPreviewElement

/** One ancestor part a preview mounts a part inside: its part id and the props it gets. */
export type IPartPreviewParent = {
  readonly part: string
  readonly props?: Readonly<Record<string, unknown>>
}

/**
 * Declarative preview specification owned by a part (`definePart({ editor: { preview } })`).
 * Consumed generically by preview runtimes with zero part-id branching.
 */
export type IPartPreviewSpec = {
  /**
   * Ancestor parts the preview mounts the part inside, outermost first, for parts that need a
   * parent context (a dialog title inside a dialog). Each names a part id and its props.
   */
  readonly parents?: readonly IPartPreviewParent[]
  /** Ancestor tag chain wrapping the part in preview (e.g. `'table > tbody > tr'`). */
  readonly wrapper?: string
  /** Optional Tailwind class string applied to the outermost wrapper element. */
  readonly wrapperClassName?: string
  /** Optional sibling node rendered before the part inside the wrapper. */
  readonly before?: IPartPreviewChild
  /** Optional sibling node rendered after the part inside the wrapper. */
  readonly after?: IPartPreviewChild
  /** Declarative example children injected when the part is a container. */
  readonly children?: readonly IPartPreviewChild[]
  /** Optional preview box size hints (Tailwind classes or pixel dimensions). */
  readonly size?: {
    readonly width?: number
    readonly height?: number
    readonly className?: string
  }
  /**
   * Controls fallback placeholder injection for `container: true` parts when `children` is unset.
   * Set `false` for containers whose example props already render visible content, or supply a
   * localized placeholder text.
   */
  readonly placeholder?: boolean | ILocalizedText
}

/** Optional editor display metadata declared inside `definePart({ editor: { ... } })`. */
export type IPartEditorDisplayMeta = {
  readonly title?: ILocalizedText
  readonly label?: ILocalizedText
  readonly description?: ILocalizedText
  readonly category?: ILocalizedText
  readonly preview?: IPartPreviewSpec
}

/** Minimal part or unit shape accepted by `resolvePartDisplayInfo` (unit, config, or flat record). */
export type IPartDisplayInput = {
  readonly id?: string
  readonly title?: ILocalizedText
  readonly label?: ILocalizedText
  readonly description?: ILocalizedText
  readonly category?: ILocalizedText
  readonly editor?: IPartEditorDisplayMeta
  readonly config?: {
    readonly kind?: string
    readonly title?: ILocalizedText
    readonly label?: ILocalizedText
    readonly description?: ILocalizedText
    readonly category?: ILocalizedText
    readonly editor?: IPartEditorDisplayMeta
  }
}

/**
 * Optional message catalog map passed to `resolvePartDisplayInfo`: either locale-keyed (`{ zh: {
 * key: '...' }, en: { key: '...' } }`) or flat (`{ key: '...' }`) for the active locale.
 */
export type IPartMessageCatalogs = Readonly<
  Record<string, string | Readonly<Record<string, string>>>
>

/** Resolved human-facing display fields for a part or material unit in one locale. */
export type IResolvedPartDisplayInfo = {
  /** Resolved localized title when declared, or raw `id` when omitted (never humanized). */
  readonly label: string
  /** Resolved localized description, or `''` when omitted. */
  readonly description: string
  /** Resolved localized category, or `''` when omitted. */
  readonly category: string
  /** True when `label` came from declared metadata/messages; false when falling back to raw `id`. */
  readonly hasTitle: boolean
}

/** Supported primary UI locales normalized by `normalizeUiLocale`. */
export type IUiLocale = 'en' | 'zh'

/** Canonical fallback UI locale used when no supported locale tag is provided. */
export const DEFAULT_UI_LOCALE: IUiLocale = 'en'

/** Normalizes a BCP-47 locale tag to its lowercase primary language subtag (`'zh-CN'` -> `'zh'`). */
export function normalizeLocaleTag(locale: string): string {
  const lower = locale.trim().toLowerCase()
  const sep = lower.search(/[-_]/)
  return sep > 0 ? lower.slice(0, sep) : lower
}

/**
 * Normalizes any raw locale value (e.g. `'zh-CN'`, `'en-US'`, `undefined`) to one canonical UI
 * locale (`'zh'` or `'en'`), falling back to `fallback` (default `DEFAULT_UI_LOCALE`, `'en'`).
 */
export function normalizeUiLocale(
  locale: unknown,
  fallback: IUiLocale = DEFAULT_UI_LOCALE
): IUiLocale {
  if (typeof locale === 'string') {
    const base = normalizeLocaleTag(locale)
    if (base === 'zh') return 'zh'
    if (base === 'en') return 'en'
  }
  return fallback
}

/** Looks up a single message key in a locale-keyed or flat message catalog map. */
function lookupMessageKey(
  key: string,
  locale: string,
  baseLocale: string,
  messages: IPartMessageCatalogs | undefined
): string | undefined {
  if (messages === undefined || key.length === 0) return undefined
  /** Candidate key forms: exact key and `<ns>:`-stripped leaf key. */
  const colon = key.indexOf(':')
  const leafKey = colon > 0 && colon + 1 < key.length ? key.slice(colon + 1) : undefined

  const localeCandidates = [locale, baseLocale, 'en', 'zh']
  for (const loc of localeCandidates) {
    const table = messages[loc]
    if (table !== undefined && typeof table === 'object') {
      const exact = table[key]
      if (typeof exact === 'string' && exact.trim().length > 0) return exact.trim()
      if (leafKey !== undefined) {
        const stripped = table[leafKey]
        if (typeof stripped === 'string' && stripped.trim().length > 0) return stripped.trim()
      }
    }
  }

  const flatExact = messages[key]
  if (typeof flatExact === 'string' && flatExact.trim().length > 0) return flatExact.trim()
  if (leafKey !== undefined) {
    const flatStripped = messages[leafKey]
    if (typeof flatStripped === 'string' && flatStripped.trim().length > 0) {
      return flatStripped.trim()
    }
  }
  return undefined
}

/** Resolves one `ILocalizedText` value against `locale` and optional `messages`. */
function resolveLocalizedValue(
  value: ILocalizedText | undefined,
  locale: string,
  baseLocale: string,
  messages: IPartMessageCatalogs | undefined
): string | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'string') {
    const trimmed = value.trim()
    if (trimmed.length === 0) return undefined
    const translated = lookupMessageKey(trimmed, locale, baseLocale, messages)
    return translated ?? trimmed
  }
  if ('$t' in value && typeof value.$t === 'string') {
    return lookupMessageKey(value.$t, locale, baseLocale, messages)
  }
  const dict = value as Readonly<Record<string, string>>
  const exact = dict[locale]
  if (typeof exact === 'string' && exact.trim().length > 0) return exact.trim()
  const base = dict[baseLocale]
  if (typeof base === 'string' && base.trim().length > 0) return base.trim()
  const fallback = dict.en ?? dict.zh
  if (typeof fallback === 'string' && fallback.trim().length > 0) return fallback.trim()
  for (const candidate of Object.values(dict)) {
    if (typeof candidate === 'string' && candidate.trim().length > 0) return candidate.trim()
  }
  return undefined
}

/**
 * Looks up conventional message keys for a part field (`part.<id>.<field>` /
 * `part.<slug>.<field>`).
 */
function lookupPartConventionMessage(
  partId: string | undefined,
  field: 'title' | 'label' | 'description' | 'category',
  locale: string,
  baseLocale: string,
  messages: IPartMessageCatalogs | undefined
): string | undefined {
  if (partId === undefined || partId.length === 0 || messages === undefined) return undefined
  const colon = partId.lastIndexOf(':')
  const slug = colon >= 0 ? partId.slice(colon + 1) : partId
  const candidates = [
    `part.${partId}.${field}`,
    `part.${slug}.${field}`,
    `${partId}.${field}`,
    `${slug}.${field}`
  ]
  for (const key of candidates) {
    const hit = lookupMessageKey(key, locale, baseLocale, messages)
    if (hit !== undefined) return hit
  }
  return undefined
}

/** Returns true when `value` is a non-empty `ILocalizedText` (string, `$t` ref, or locale dict). */
function isNonEmptyLocalizedText(value: unknown): value is ILocalizedText {
  if (typeof value === 'string') return value.trim().length > 0
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Readonly<Record<string, unknown>>
  if ('$t' in record) return typeof record.$t === 'string' && record.$t.trim().length > 0
  const entries = Object.entries(record)
  if (entries.length === 0) return false
  let hasNonEmpty = false
  for (const [, entryVal] of entries) {
    if (typeof entryVal !== 'string') return false
    if (entryVal.trim().length > 0) hasNonEmpty = true
  }
  return hasNonEmpty
}

/**
 * Extracts the declared raw localized `title` from a unit config (preferring `editor.title` /
 * `editor.label`, then top-level `title` / `label`), or `undefined` when absent.
 */
export function extractUnitTitle(
  config: IPartDisplayInput['config'] | Readonly<Record<string, unknown>> | undefined
): ILocalizedText | undefined {
  if (config === undefined || config === null || typeof config !== 'object') return undefined
  const rec = config as Readonly<Record<string, unknown>>
  const ed =
    rec.editor !== null && typeof rec.editor === 'object'
      ? (rec.editor as Readonly<Record<string, unknown>>)
      : undefined
  const candidates = [ed?.title, ed?.label, rec.title, rec.label]
  for (const candidate of candidates) {
    if (isNonEmptyLocalizedText(candidate)) return candidate
  }
  return undefined
}

/**
 * Extracts the declared raw localized `description` from a unit config (preferring
 * `editor.description`, then top-level `description`), or `undefined` when absent.
 */
export function extractUnitDescription(
  config: IPartDisplayInput['config'] | Readonly<Record<string, unknown>> | undefined
): ILocalizedText | undefined {
  if (config === undefined || config === null || typeof config !== 'object') return undefined
  const rec = config as Readonly<Record<string, unknown>>
  const ed =
    rec.editor !== null && typeof rec.editor === 'object'
      ? (rec.editor as Readonly<Record<string, unknown>>)
      : undefined
  const candidates = [ed?.description, rec.description]
  for (const candidate of candidates) {
    if (isNonEmptyLocalizedText(candidate)) return candidate
  }
  return undefined
}

/** Resolves the first non-empty localized value from a list of candidate `ILocalizedText` entries. */
function firstResolved(
  candidates: readonly (ILocalizedText | undefined)[],
  locale: string,
  baseLocale: string,
  messages: IPartMessageCatalogs | undefined
): string | undefined {
  for (const candidate of candidates) {
    const resolved = resolveLocalizedValue(candidate, locale, baseLocale, messages)
    if (resolved !== undefined) return resolved
  }
  return undefined
}

/**
 * Resolves localized `{ label, description, category, hasTitle }` for a part or material unit in
 * `locale` (`zh` / `en`), consulting (in order):
 *
 * 1. Explicit `editor.*` and top-level `title` / `label` / `description` / `category` fields
 *    (supporting plain strings, `{ $t: 'key' }`, and `{ zh, en }` dictionaries);
 * 2. Conventional keys in `messages` (`part.<id>.<field>`, `part.<slug>.<field>`);
 * 3. Raw `part.id` fallback with `hasTitle: false` (never builds an English title from the id).
 */
export function resolvePartDisplayInfo(
  part: IPartDisplayInput,
  locale: string,
  messages?: IPartMessageCatalogs
): IResolvedPartDisplayInfo {
  /** Base language tag (e.g. `'zh'` for `'zh-CN'`). */
  const baseLocale = normalizeLocaleTag(locale)
  /** Nested config object when caller passes a scanned `IUnit`. */
  const cfg = part.config
  /** Combined editor metadata (top-level `part.editor` takes precedence over `part.config.editor`). */
  const ed = part.editor
  const cfgEd = cfg?.editor

  /** Resolved declared title from metadata or message catalog, if present. */
  const declaredTitle =
    firstResolved(
      [
        ed?.title,
        ed?.label,
        part.title,
        part.label,
        cfgEd?.title,
        cfgEd?.label,
        cfg?.title,
        cfg?.label
      ],
      locale,
      baseLocale,
      messages
    ) ??
    lookupPartConventionMessage(part.id, 'title', locale, baseLocale, messages) ??
    lookupPartConventionMessage(part.id, 'label', locale, baseLocale, messages)

  /** Raw trimmed unit id used verbatim when no title is declared. */
  const rawId = part.id?.trim() ?? ''
  const hasTitle = declaredTitle !== undefined
  const label = declaredTitle ?? rawId

  const description =
    firstResolved(
      [ed?.description, part.description, cfgEd?.description, cfg?.description],
      locale,
      baseLocale,
      messages
    ) ??
    lookupPartConventionMessage(part.id, 'description', locale, baseLocale, messages) ??
    ''

  const category =
    firstResolved(
      [ed?.category, part.category, cfgEd?.category, cfg?.category],
      locale,
      baseLocale,
      messages
    ) ??
    lookupPartConventionMessage(part.id, 'category', locale, baseLocale, messages) ??
    ''

  return { label, description, category, hasTitle }
}

/** Allowed locale dictionary keys recognized inside localized `editor.examples` entries. */
const LOCALE_DICT_KEYS: ReadonlySet<string> = new Set([
  'zh',
  'en',
  'zh-CN',
  'zh-TW',
  'en-US',
  'en-GB'
])

/** Returns true when `value` is a locale-keyed dictionary (`{ zh, en, ... }`) with string values. */
function isLocaleDictionary(value: Readonly<Record<string, unknown>>): boolean {
  /** Keys declared on the candidate object. */
  const keys = Object.keys(value)
  if (keys.length === 0) return false
  let hasPrimary = false
  for (const key of keys) {
    if (!LOCALE_DICT_KEYS.has(key) || typeof value[key] !== 'string') return false
    if (key === 'zh' || key === 'en') hasPrimary = true
  }
  return hasPrimary
}

/** Resolves a single `ILocalizedText` value into a string for `locale`, returning `''` if unset. */
export function resolveLocalizedText(
  value: ILocalizedText | undefined,
  locale: string,
  messages?: IPartMessageCatalogs
): string {
  /** Base language tag (e.g. `'zh'` for `'zh-CN'`). */
  const baseLocale = normalizeLocaleTag(locale)
  return resolveLocalizedValue(value, locale, baseLocale, messages) ?? ''
}

/**
 * Recursively resolves localized `{ zh, en }` dictionaries and `{ $t: 'key' }` references inside an
 * arbitrary `editor.examples` prop value for `locale`.
 */
export function resolveLocalizedExampleValue(
  value: unknown,
  locale: string,
  messages?: IPartMessageCatalogs
): unknown {
  if (value === null || value === undefined || typeof value !== 'object') return value
  if (Array.isArray(value)) {
    /** Resolved array copy preserving item order. */
    const out: unknown[] = []
    for (const item of value) {
      out.push(resolveLocalizedExampleValue(item, locale, messages))
    }
    return out
  }
  /** Candidate record to inspect for `$t`, locale dict, or nested props. */
  const record = value as Readonly<Record<string, unknown>>
  /** Base language tag (e.g. `'zh'` for `'zh-CN'`). */
  const baseLocale = normalizeLocaleTag(locale)
  if (Object.keys(record).length === 1 && typeof record.$t === 'string') {
    return lookupMessageKey(record.$t, locale, baseLocale, messages) ?? record.$t
  }
  if (isLocaleDictionary(record)) {
    return (
      resolveLocalizedValue(
        record as Readonly<Record<string, string>>,
        locale,
        baseLocale,
        messages
      ) ?? ''
    )
  }
  /** Resolved shallow clone with localized nested fields. */
  const resolved: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(record)) {
    resolved[key] = resolveLocalizedExampleValue(entry, locale, messages)
  }
  return resolved
}

/** Resolves all localized values inside an `editor.examples[0]` prop record for `locale`. */
export function resolveLocalizedExampleProps(
  example: Readonly<Record<string, unknown>> | undefined,
  locale: string,
  messages?: IPartMessageCatalogs
): Record<string, unknown> {
  if (example === undefined) return {}
  /** Resolved prop record for the target locale. */
  const out: Record<string, unknown> = {}
  for (const [key, entry] of Object.entries(example)) {
    out[key] = resolveLocalizedExampleValue(entry, locale, messages)
  }
  return out
}
