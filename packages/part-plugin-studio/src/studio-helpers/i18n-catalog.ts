/** Pure message-catalog resolution helpers for inline zh/en text & aria-label editing in Studio. */
import type { IUnit } from '../helpers/types.ts'

/** Non-enum string prop names treated as localized human-facing text in the inspector. */
const TEXT_PROP_NAMES: ReadonlySet<string> = new Set([
  'alt',
  'badge',
  'caption',
  'countLabel',
  'description',
  'emptyText',
  'fallbackText',
  'fallbackTitle',
  'header',
  'label',
  'placeholder',
  'resetLabel',
  'text',
  'title',
  'tooltip'
])

/** Resolved bilingual values and message reference metadata for a text prop or aria-label. */
export type IResolvedI18nField = {
  readonly isMessageRef: boolean
  readonly refKey: string
  readonly unitId: string
  /**
   * Chinese text; undefined for a message reference whose key the known catalog does not hold yet
   * (for example right after an edit created it), so editors keep their draft.
   */
  readonly zh: string | undefined
  /** English text; undefined under the same condition as `zh`. */
  readonly en: string | undefined
}

/** True when `value` is a declarative `{ $t: string }` i18n message reference. */
export function isMessageRefValue(value: unknown): value is { readonly $t: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    !Array.isArray(value) &&
    '$t' in value &&
    typeof (value as { readonly $t?: unknown }).$t === 'string'
  )
}

/** True when a part prop should render side-by-side zh/en message inputs. */
export function isEditableTextProp(
  name: string,
  type: string,
  options: readonly string[] | undefined,
  rawValue: unknown
): boolean {
  if (isMessageRefValue(rawValue)) return true
  if (options !== undefined && options.length > 0) return false
  return type === 'string' && TEXT_PROP_NAMES.has(name)
}

/** Locale-to-dictionary tables of a scanned `messages` unit; `undefined` when it holds none. */
export function readUnitLocales(
  unit: IUnit
): Readonly<Record<string, Readonly<Record<string, string>>>> | undefined {
  const cfg = unit.config as
    | {
        readonly locales?: Readonly<Record<string, Readonly<Record<string, string>>>>
        readonly messages?: Readonly<Record<string, Readonly<Record<string, string>>>>
        readonly catalogs?: Readonly<Record<string, Readonly<Record<string, string>>>>
      }
    | undefined
  if (!cfg) return undefined
  if (cfg.locales && typeof cfg.locales === 'object') return cfg.locales
  if (cfg.messages && typeof cfg.messages === 'object') return cfg.messages
  if (cfg.catalogs && typeof cfg.catalogs === 'object') return cfg.catalogs
  return undefined
}

/**
 * Resolves the default `messages` unit id (`common` when present, otherwise the first messages
 * unit).
 */
export function resolveDefaultMessagesUnitId(units: readonly IUnit[] | undefined): string {
  let first: string | undefined
  for (const unit of units ?? []) {
    if (unit.kind !== 'messages') continue
    if (unit.id === 'common') return 'common'
    if (first === undefined) first = unit.id
  }
  return first ?? 'common'
}

/**
 * True for a literal `{ zh, en }` pair: the label of a custom layout region that is not saved yet,
 * before the save moves it into the messages catalog.
 */
export function isBilingualLiteral(
  value: unknown
): value is { readonly zh: string; readonly en: string } {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { readonly zh?: unknown }).zh === 'string' &&
    typeof (value as { readonly en?: unknown }).en === 'string'
  )
}

/** Resolves bilingual `{ zh, en }` values for a `$t` reference or literal string from project units. */
export function resolveI18nField(
  units: readonly IUnit[] | undefined,
  rawValue: unknown
): IResolvedI18nField {
  const defaultUnitId = resolveDefaultMessagesUnitId(units)
  if (isBilingualLiteral(rawValue)) {
    return { isMessageRef: false, refKey: '', unitId: defaultUnitId, ...rawValue }
  }
  if (!isMessageRefValue(rawValue)) {
    const literal = typeof rawValue === 'string' ? rawValue : ''
    return { isMessageRef: false, refKey: '', unitId: defaultUnitId, zh: literal, en: literal }
  }
  const refKey = rawValue.$t
  const colonIdx = refKey.indexOf(':')
  const unitId = colonIdx > 0 ? refKey.slice(0, colonIdx) : defaultUnitId
  const localKey = colonIdx > 0 ? refKey.slice(colonIdx + 1) : refKey
  let zh: string | undefined
  let en: string | undefined
  for (const unit of units ?? []) {
    if (unit.kind !== 'messages') continue
    if (unit.id !== unitId && (colonIdx > 0 || unit.id !== defaultUnitId)) continue
    const locales = readUnitLocales(unit)
    if (!locales) continue
    if (typeof locales.zh?.[localKey] === 'string') zh = locales.zh[localKey]
    if (typeof locales.en?.[localKey] === 'string') en = locales.en[localKey]
    break
  }
  return { isMessageRef: true, refKey, unitId, zh, en }
}
