/** Pure page-title resolver expanding `{ $t: key }` references against scanned project messages. */
import { defineHelper } from '@migaia/part-host'

/** Minimal unit descriptor needed to inspect scanned message catalogs. */
type IMessageUnitLike = {
  readonly id?: string
  readonly kind: string
  readonly config?: Readonly<Record<string, unknown>>
}

/** Resolves a page title (plain string or `{ $t: key }` reference) to a render-safe string. */
export function resolvePageTitle(
  rawTitle: unknown,
  fallbackId: string,
  units: readonly IMessageUnitLike[],
  locale: string
): string {
  if (typeof rawTitle === 'string' && rawTitle.trim().length > 0) return rawTitle
  if (rawTitle !== null && typeof rawTitle === 'object' && '$t' in rawTitle) {
    /** Message key referenced by `{ $t }`. */
    const rawKey = (rawTitle as { readonly $t?: unknown }).$t
    if (typeof rawKey === 'string' && rawKey.length > 0) {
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
        const table = localesMap[locale] ?? localesMap.en ?? localesMap.zh
        const hit = table?.[key] ?? table?.[rawKey]
        if (typeof hit === 'string' && hit.trim().length > 0) return hit
      }
      return fallbackId
    }
  }
  return fallbackId
}

export default defineHelper({})
