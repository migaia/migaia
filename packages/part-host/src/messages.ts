/**
 * Canonical message-catalog extractor and project lookup builder (`@migaia/part-host`): single
 * owner for reading statically scanned `messages` units, building collision-safe project message
 * lookup tables, and expanding `{ $t }` references into localized dictionaries.
 */
import type { ILocalizedText } from './define.ts'
import type { IProject, IUnit } from './scan.ts'

/** Static `{ [locale]: { [key]: string } }` table extracted from a `messages` unit. */
export type IMessageCatalogTable = Readonly<Record<string, Readonly<Record<string, string>>>>

/** Options filtering which `messages` units `collectProjectMessageTables` inspects. */
export type ICollectMessageTablesOptions = {
  /** Optional unit origin filter (`'project'`, `'library'`, or `'plugin'`). */
  readonly origin?: IUnit['origin']
}

/**
 * Collision-safe message lookup tables collected across a scanned project's `messages` units.
 *
 * Qualified keys (`<unitId>:<key>`) are always populated per unit. Unqualified bare keys are
 * populated only when unambiguous within the highest-priority owning tier (`project` takes
 * precedence over `plugin`/`library`). Any bare key declared by multiple units in the same owning
 * tier is excluded from bare lookup and listed in `collidedKeys`.
 */
export type IProjectMessageTables = {
  /** Flattened Chinese lookup map (`<unitId>:<key>` plus unambiguous bare keys). */
  readonly zh: Readonly<Record<string, string>>
  /** Flattened English lookup map (`<unitId>:<key>` plus unambiguous bare keys). */
  readonly en: Readonly<Record<string, string>>
  /** Flattened lookup maps for every declared locale (`<unitId>:<key>` plus unambiguous bare keys). */
  readonly byLocale: IMessageCatalogTable
  /** Per-unit extracted locale tables keyed by scanned `unit.id`. */
  readonly byUnit: Readonly<Record<string, IMessageCatalogTable>>
  /** Bare keys that collided across multiple message units and require `<unitId>:<key>`. */
  readonly collidedKeys: ReadonlySet<string>
}

/** Internal ownership record for tracking bare-key collisions within one priority tier. */
type IBareKeyBucket = {
  readonly unitId: string
  readonly values: Map<string, string>
}

/** Ensures a mutable string dictionary exists for `locale` inside `target`. */
function ensureLocaleBucket(
  target: Record<string, Record<string, string>>,
  locale: string
): Record<string, string> {
  /** Existing locale dictionary, if already initialized. */
  const existing = target[locale]
  if (existing !== undefined) return existing
  /** Newly created mutable dictionary for `locale`. */
  const created: Record<string, string> = {}
  target[locale] = created
  return created
}

/** Records a key's per-locale value in a tier's bare-key map, flagging cross-unit collisions. */
function trackBareKey(
  owners: Map<string, IBareKeyBucket>,
  collided: Set<string>,
  unitId: string,
  locale: string,
  key: string,
  value: string
): void {
  if (collided.has(key)) return
  /** Existing ownership record for `key` within this tier. */
  const existing = owners.get(key)
  if (existing === undefined) {
    /** Initial ownership bucket for `key`. */
    const values = new Map<string, string>()
    values.set(locale, value)
    owners.set(key, { unitId, values })
    return
  }
  if (existing.unitId !== unitId) {
    collided.add(key)
    owners.delete(key)
    return
  }
  existing.values.set(locale, value)
}

/**
 * Extracts static `{ [locale]: { [key]: string } }` tables from a single scanned `messages` unit.
 * Returns `undefined` when `unit` is not a `messages` unit or carries no static literal table.
 */
export function extractUnitMessageCatalogs(unit: IUnit): IMessageCatalogTable | undefined {
  if (unit.config.kind !== 'messages') return undefined
  /** Statically extracted catalog object literal referenced by `unit.config.catalogs`. */
  const rawCatalogs = unit.literals?.get(unit.config.catalogs)
  if (rawCatalogs === null || typeof rawCatalogs !== 'object' || Array.isArray(rawCatalogs)) {
    return undefined
  }
  /** Extracted locale-to-key string map. */
  const locales: Record<string, Record<string, string>> = {}
  let hasEntries = false
  for (const [locale, rawDict] of Object.entries(
    rawCatalogs as Readonly<Record<string, unknown>>
  )) {
    if (rawDict === null || typeof rawDict !== 'object' || Array.isArray(rawDict)) continue
    /** Extracted string entries for `locale`. */
    const entries: Record<string, string> = {}
    for (const [msgKey, msgVal] of Object.entries(rawDict as Readonly<Record<string, unknown>>)) {
      if (typeof msgVal !== 'string') continue
      entries[msgKey] = msgVal
      hasEntries = true
    }
    locales[locale] = entries
  }
  return hasEntries ? locales : undefined
}

/**
 * Collects collision-safe message lookup tables across all scanned `messages` units in `project` in
 * O(units + keys).
 */
export function collectProjectMessageTables(
  project: IProject,
  options?: ICollectMessageTablesOptions
): IProjectMessageTables {
  /** Mutable locale tables populated with qualified keys and unambiguous bare keys. */
  const byLocale: Record<string, Record<string, string>> = { zh: {}, en: {} }
  /** Per-unit extracted catalogs keyed by `unit.id`. */
  const byUnit: Record<string, IMessageCatalogTable> = {}
  /** Project-tier bare key owners (`origin === 'project'`). */
  const projectOwners = new Map<string, IBareKeyBucket>()
  /** Project-tier bare keys colliding across two or more project message units. */
  const projectCollided = new Set<string>()
  /** Non-project-tier bare key owners (`plugin` / `library`). */
  const externalOwners = new Map<string, IBareKeyBucket>()
  /** Non-project-tier bare keys colliding across two or more external message units. */
  const externalCollided = new Set<string>()

  for (const unit of project.units.values()) {
    if (unit.config.kind !== 'messages') continue
    if (options?.origin !== undefined && unit.origin !== options.origin) continue
    /** Extracted static catalog table for this message unit. */
    const catalogs = extractUnitMessageCatalogs(unit)
    if (catalogs === undefined) continue
    byUnit[unit.id] = catalogs
    /** Whether this unit belongs to the higher-priority project tier. */
    const isProject = unit.origin === 'project'
    const owners = isProject ? projectOwners : externalOwners
    const collided = isProject ? projectCollided : externalCollided
    for (const [locale, dict] of Object.entries(catalogs)) {
      const target = ensureLocaleBucket(byLocale, locale)
      for (const [msgKey, rawVal] of Object.entries(dict)) {
        const trimmed = rawVal.trim()
        if (trimmed.length === 0) continue
        target[`${unit.id}:${msgKey}`] = trimmed
        trackBareKey(owners, collided, unit.id, locale, msgKey, trimmed)
      }
    }
  }

  /** Final set of bare keys excluded due to same-tier cross-unit collisions. */
  const collidedKeys = new Set<string>(projectCollided)
  for (const [key, bucket] of projectOwners) {
    for (const [locale, val] of bucket.values) {
      ensureLocaleBucket(byLocale, locale)[key] = val
    }
  }
  for (const key of externalCollided) {
    if (!projectOwners.has(key)) collidedKeys.add(key)
  }
  for (const [key, bucket] of externalOwners) {
    if (projectOwners.has(key) || projectCollided.has(key)) continue
    for (const [locale, val] of bucket.values) {
      ensureLocaleBucket(byLocale, locale)[key] = val
    }
  }

  return {
    zh: byLocale.zh ?? {},
    en: byLocale.en ?? {},
    byLocale,
    byUnit,
    collidedKeys
  }
}

/**
 * Expands a `{ $t }` reference into a `{ zh, en }` localized dictionary using `tables`.
 *
 * Qualified keys (`<unitId>:<key>`) always resolve against the exact qualified entry first, falling
 * back to the bare leaf key only when that leaf key did not collide across units.
 */
export function expandLocalizedMessageRef(
  value: ILocalizedText | undefined,
  tables: IProjectMessageTables
): ILocalizedText | undefined {
  if (value === undefined) return undefined
  if (typeof value === 'object' && '$t' in value && typeof value.$t === 'string') {
    /** Trimmed message lookup key from `{ $t }`. */
    const rawKey = value.$t.trim()
    /** Namespace separator index (`<ns>:<key>`). */
    const colon = rawKey.indexOf(':')
    /** Optional unqualified leaf key when `rawKey` is namespaced. */
    const leaf = colon > 0 && colon + 1 < rawKey.length ? rawKey.slice(colon + 1) : undefined
    /** Whether falling back to `leaf` is safe (unambiguous across units). */
    const canFallbackLeaf = leaf !== undefined && !tables.collidedKeys.has(leaf)
    const zh = tables.zh[rawKey] ?? (canFallbackLeaf ? tables.zh[leaf] : undefined)
    const en = tables.en[rawKey] ?? (canFallbackLeaf ? tables.en[leaf] : undefined)
    if (zh !== undefined || en !== undefined) {
      return {
        ...(zh === undefined ? {} : { zh }),
        ...(en === undefined ? {} : { en })
      }
    }
    return undefined
  }
  return value
}
