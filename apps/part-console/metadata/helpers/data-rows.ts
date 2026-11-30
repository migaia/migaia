/** Pure row projection helpers and static showcase tables for Data & Materials derives. */
import { defineHelper, resolvePartDisplayInfo } from '@migaia/part-host'
import { govKindLabel } from './gov-labels.ts'

/** Projects graph nodes matching `kinds` into searchable table rows with localized kind labels. */
export function projectMapRows(
  nodes: readonly Record<string, unknown>[],
  kinds: ReadonlySet<string>,
  prefix: string,
  fallbackKind: string,
  query: string,
  locale = 'zh'
) {
  const loc = locale === 'en' ? 'en' : 'zh'
  return nodes
    .filter((n) => typeof n.kind === 'string' && kinds.has(n.kind))
    .map((n, i) => {
      const rawKind = typeof n.kind === 'string' ? n.kind : fallbackKind
      const rawId = typeof n.id === 'string' ? n.id : `${prefix}-${i}`
      const rawName = typeof n.label === 'string' && n.label.trim() !== '' ? n.label.trim() : rawId
      const colonIdx = rawName.indexOf(':')
      const cleanId =
        colonIdx > 0 && colonIdx < rawName.length - 1 ? rawName.slice(colonIdx + 1) : rawName
      const resolved = resolvePartDisplayInfo({ id: cleanId }, loc)
      return {
        id: rawId,
        name: resolved.label,
        kind: govKindLabel(locale, rawKind),
        address: typeof n.address === 'string' ? n.address : rawId
      }
    })
    .filter(
      (r) =>
        query === '' ||
        r.name.toLowerCase().includes(query) ||
        r.kind.toLowerCase().includes(query) ||
        r.address.toLowerCase().includes(query)
    )
}

/** Static theme token swatches shown in the Materials view (`ITianshuTokenSwatchRow` shape). */
export const TOKEN_SWATCH_ROWS = [
  { name: '--bg', dark: 'oklch(0.145 0.012 260)', light: 'oklch(0.985 0.004 260)' },
  { name: '--surface', dark: 'oklch(0.185 0.014 260)', light: 'oklch(1 0 0)' },
  { name: '--text', dark: 'oklch(0.95 0.008 85)', light: 'oklch(0.20 0.02 262)' },
  { name: '--accent', dark: 'oklch(0.79 0.145 78)', light: 'oklch(0.54 0.14 68)' },
  { name: '--indigo', dark: 'oklch(0.72 0.14 265)', light: 'oklch(0.48 0.16 265)' },
  { name: '--line', dark: 'oklch(0.32 0.015 260)', light: 'oklch(0.88 0.008 260)' }
] as const

/** Static i18n sample matrix shown in the Materials view. */
export const MESSAGE_MATRIX_ROWS = [
  { key: 'nav.projectMap', zh: '项目地图', en: 'Map' },
  { key: 'nav.materials', zh: '物料', en: 'Materials' },
  { key: 'project.copyBtn', zh: '复制项目', en: 'Copy project' }
] as const

export default defineHelper({})
