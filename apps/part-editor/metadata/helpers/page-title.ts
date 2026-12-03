/** Pure page-title resolver expanding `{ $t: key }` references against scanned project messages. */
import { defineHelper } from '@migaia/part-host'

/** Minimal unit descriptor needed to inspect scanned message catalogs. */
type IMessageUnitLike = {
  readonly id?: string
  readonly kind: string
  readonly config?: Readonly<Record<string, unknown>>
}

/** Message key of a `{ $t }` reference, or `undefined` for any other value. */
function messageKeyOf(raw: unknown): string | undefined {
  if (raw === null || typeof raw !== 'object' || !('$t' in raw)) return undefined
  /** Referenced key. */
  const key = (raw as { readonly $t?: unknown }).$t
  return typeof key === 'string' && key.length > 0 ? key : undefined
}

/**
 * Catalog value of `rawKey` (optionally `<unit>:<key>`) in `locale`, falling back to en and then zh
 * when `strict` is false. Returns `undefined` when no messages unit has a non-empty value.
 */
function lookupMessage(
  rawKey: string,
  units: readonly IMessageUnitLike[],
  locale: string,
  strict: boolean
): string | undefined {
  const colonIdx = rawKey.indexOf(':')
  const targetNs = colonIdx > 0 ? rawKey.slice(0, colonIdx) : undefined
  const key = colonIdx > 0 ? rawKey.slice(colonIdx + 1) : rawKey
  for (const unit of units) {
    if (unit.kind !== 'messages' || !unit.config) continue
    if (targetNs !== undefined && unit.id !== undefined && unit.id !== targetNs) continue
    const cfg = unit.config
    const localesMap = (cfg.locales ?? cfg.messages ?? cfg) as Readonly<
      Record<string, Readonly<Record<string, unknown>> | undefined>
    >
    const table = strict
      ? localesMap[locale]
      : (localesMap[locale] ?? localesMap.en ?? localesMap.zh)
    const hit = table?.[key] ?? table?.[rawKey]
    if (typeof hit === 'string' && hit.trim().length > 0) return hit
  }
  return undefined
}

/** Resolves a page title (plain string or `{ $t: key }` reference) to a render-safe string. */
export function resolvePageTitle(
  rawTitle: unknown,
  fallbackId: string,
  units: readonly IMessageUnitLike[],
  locale: string
): string {
  if (typeof rawTitle === 'string' && rawTitle.trim().length > 0) return rawTitle
  /** Referenced message key. */
  const key = messageKeyOf(rawTitle)
  if (key === undefined) return fallbackId
  return lookupMessage(key, units, locale, false) ?? fallbackId
}

/**
 * Zh and en values of a page text for its bilingual editor: the catalog values of a `{ $t }`
 * reference, a plain string as both, and empty strings when the text is not set.
 */
export function resolveTextValues(
  raw: unknown,
  units: readonly IMessageUnitLike[]
): { readonly zh: string; readonly en: string } {
  if (typeof raw === 'string') return { zh: raw, en: raw }
  /** Referenced message key. */
  const key = messageKeyOf(raw)
  if (key === undefined) return { zh: '', en: '' }
  return {
    zh: lookupMessage(key, units, 'zh', true) ?? '',
    en: lookupMessage(key, units, 'en', true) ?? ''
  }
}

export default defineHelper({})
