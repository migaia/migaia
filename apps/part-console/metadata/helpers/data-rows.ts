/** Pure row projection helpers for Data & Materials derives. */
import {
  defineHelper,
  normalizeUiLocale,
  resolvePartDisplayInfo,
  type ILocalizedText
} from '@migaia/part-host'
import { govKindLabel } from './gov-labels.ts'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'

/** Resolves localized `{ label, hasTitle, description }` for any material without humanizing ids. */
export function resolveMaterialDisplay(
  rawId: string,
  rawTitle: unknown,
  rawDescription: unknown,
  locale: 'zh' | 'en'
) {
  const title = rawTitle as ILocalizedText | undefined
  const description = rawDescription as ILocalizedText | undefined
  return resolvePartDisplayInfo({ id: rawId, title, description }, locale)
}

/** Projects graph nodes matching `kinds` into searchable table rows with localized titles/code ids. */
export function projectMapRows(
  nodes: readonly Record<string, unknown>[],
  kinds: ReadonlySet<string>,
  prefix: string,
  fallbackKind: string,
  query: string,
  locale: string = CONSOLE_DEFAULT_LOCALE
) {
  const loc = normalizeUiLocale(locale, CONSOLE_DEFAULT_LOCALE)
  return nodes
    .filter((n) => typeof n.kind === 'string' && kinds.has(n.kind))
    .map((n, i) => {
      const rawKind = typeof n.kind === 'string' ? n.kind : fallbackKind
      const rawId = typeof n.id === 'string' ? n.id : `${prefix}-${i}`
      const rawUnitId =
        typeof n.label === 'string' && n.label.trim() !== '' ? n.label.trim() : rawId
      const resolved = resolveMaterialDisplay(rawUnitId, n.title, n.description, loc)
      return {
        id: rawId,
        rawUnitId,
        name: resolved.label,
        nameMono: !resolved.hasTitle,
        kind: govKindLabel(locale, rawKind),
        address: typeof n.address === 'string' ? n.address : rawId
      }
    })
    .filter(
      (r) =>
        query === '' ||
        r.name.toLowerCase().includes(query) ||
        r.rawUnitId.toLowerCase().includes(query) ||
        r.kind.toLowerCase().includes(query) ||
        r.address.toLowerCase().includes(query)
    )
}

export default defineHelper({})
