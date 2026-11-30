/** Pure row projection helpers and static showcase tables for Data & Materials derives. */
import { defineHelper } from '@migaia/part-host'

/** Projects graph nodes matching `kinds` into searchable table rows. */
export function projectMapRows(
  nodes: readonly Record<string, unknown>[],
  kinds: ReadonlySet<string>,
  prefix: string,
  fallbackKind: string,
  query: string
) {
  return nodes
    .filter((n) => typeof n.kind === 'string' && kinds.has(n.kind))
    .map((n, i) => ({
      id: typeof n.id === 'string' ? n.id : `${prefix}-${i}`,
      name: typeof n.label === 'string' ? n.label : String(n.id ?? ''),
      kind: typeof n.kind === 'string' ? n.kind : fallbackKind,
      address: typeof n.address === 'string' ? n.address : String(n.id ?? '')
    }))
    .filter(
      (r) =>
        query === '' || r.name.toLowerCase().includes(query) || r.kind.toLowerCase().includes(query)
    )
}

/** Static theme token swatches shown in the Materials view. */
export const TOKEN_SWATCH_ROWS = [
  { token: '--bg', darkValue: 'oklch(0.145 0.012 260)', lightValue: 'oklch(0.985 0.004 260)' },
  { token: '--surface', darkValue: 'oklch(0.185 0.014 260)', lightValue: 'oklch(1 0 0)' },
  { token: '--accent', darkValue: 'oklch(0.79 0.145 78)', lightValue: 'oklch(0.54 0.14 68)' },
  { token: '--indigo', darkValue: 'oklch(0.72 0.14 265)', lightValue: 'oklch(0.48 0.16 265)' }
] as const

/** Static i18n sample matrix shown in the Materials view. */
export const MESSAGE_MATRIX_ROWS = [
  { key: 'nav.projectMap', zh: '项目地图', en: 'Map' },
  { key: 'nav.materials', zh: '物料', en: 'Materials' },
  { key: 'project.copyBtn', zh: '复制项目', en: 'Copy project' }
] as const

export default defineHelper({})
