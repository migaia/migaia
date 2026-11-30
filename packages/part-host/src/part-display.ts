/**
 * Canonical localized display-metadata resolver (`@migaia/part-host`): single source of truth for
 * resolving `{ label, description, category }` of any part per locale (`zh` / `en`) from its own
 * definition (`editor.title`, `editor.description`, `editor.category`, `title`, `description`,
 * `category`) and optional plugin/project message catalogs.
 *
 * Pure and browser-safe (zero Node.js imports) so Editor, Console Map, Material Center, and Catalog
 * share one resolver instead of duplicating per-app label tables.
 */

/** Plain string, `$t` message key reference, or locale-keyed dictionary (`{ zh, en }`). */
export type ILocalizedText = string | { readonly $t: string } | Readonly<Record<string, string>>

/** Optional editor display metadata declared inside `definePart({ editor: { ... } })`. */
export type IPartEditorDisplayMeta = {
  readonly title?: ILocalizedText
  readonly label?: ILocalizedText
  readonly description?: ILocalizedText
  readonly category?: ILocalizedText
}

/** Minimal part shape accepted by `resolvePartDisplayInfo` (unit, config, or flat record). */
export type IPartDisplayInput = {
  readonly id?: string
  readonly title?: ILocalizedText
  readonly label?: ILocalizedText
  readonly description?: ILocalizedText
  readonly category?: ILocalizedText
  readonly editor?: IPartEditorDisplayMeta
  readonly config?: {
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

/** Resolved human-facing display fields for a part in one locale. */
export type IResolvedPartDisplayInfo = {
  readonly label: string
  readonly description: string
  readonly category: string
}

/** Normalizes a locale tag (e.g. `'zh-CN'` -> `'zh'`, `'en-US'` -> `'en'`). */
function normalizeLocale(locale: string): string {
  const lower = locale.trim().toLowerCase()
  const dash = lower.indexOf('-')
  return dash > 0 ? lower.slice(0, dash) : lower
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

/** Converts a kebab-case or qualified part id (`shadcn:data-table`) into a readable title fallback. */
function humanizePartId(partId: string | undefined): string {
  if (partId === undefined || partId.trim().length === 0) return ''
  const colon = partId.lastIndexOf(':')
  const slug = colon >= 0 ? partId.slice(colon + 1) : partId
  const words: string[] = []
  for (const segment of slug.split('-')) {
    if (segment.length === 0) continue
    words.push(segment.slice(0, 1).toUpperCase() + segment.slice(1))
  }
  return words.join(' ')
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
 * Resolves localized `{ label, description, category }` for a part definition in `locale` (`zh` /
 * `en`), consulting (in order):
 *
 * 1. Explicit `editor.*` and top-level `title` / `label` / `description` / `category` fields
 *    (supporting plain strings, `{ $t: 'key' }`, and `{ zh, en }` dictionaries);
 * 2. Conventional keys in `messages` (`part.<id>.<field>`, `part.<slug>.<field>`);
 * 3. Humanized fallback from `part.id` for `label` (and `''` for missing `description`/`category`).
 */
export function resolvePartDisplayInfo(
  part: IPartDisplayInput,
  locale: string,
  messages?: IPartMessageCatalogs
): IResolvedPartDisplayInfo {
  /** Base language tag (e.g. `'zh'` for `'zh-CN'`). */
  const baseLocale = normalizeLocale(locale)
  /** Nested config object when caller passes a scanned `IUnit`. */
  const cfg = part.config
  /** Combined editor metadata (top-level `part.editor` takes precedence over `part.config.editor`). */
  const ed = part.editor
  const cfgEd = cfg?.editor

  const label =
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
    lookupPartConventionMessage(part.id, 'label', locale, baseLocale, messages) ??
    humanizePartId(part.id)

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

  return { label, description, category }
}
