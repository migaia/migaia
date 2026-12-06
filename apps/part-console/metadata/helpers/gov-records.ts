/**
 * Pure record-collection helper for the scoped governance view (real catalog & project records
 * only).
 */
import {
  AssetKind,
  defineHelper,
  resolvePartDisplayInfo,
  type ILocalizedText,
  type IScopedAssetRecord
} from '@migaia/part-host'
import { collectGovernanceOverrides, type IGovernancePlace } from './gov-overrides.ts'
import { CONSOLE_DEFAULT_LOCALE, type ConsoleLocale } from './preferences.ts'

function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

function toKind(raw: unknown): AssetKind | undefined {
  return typeof raw === 'string' && raw in AssetKind ? (raw as AssetKind) : undefined
}

/**
 * Collects real org, workspace, and project scoped asset records from catalog stores (zero fake
 * literals). Governance overrides count only for the open workspace and project (`place`); an
 * override saved elsewhere is skipped. `governanceKeys` holds `scope:kind:id` of every collected
 * governance record, the rows ship and delete may act on.
 */
export function collectGovernanceRecords(
  catalog: Record<string, unknown>,
  locale: ConsoleLocale = CONSOLE_DEFAULT_LOCALE,
  place: IGovernancePlace = {}
) {
  const orgRecords: IScopedAssetRecord[] = []
  for (const p of asRecords(catalog.presets)) {
    const id = typeof p.id === 'string' ? p.id : ''
    if (id === '') continue
    const name = typeof p.name === 'string' && p.name !== '' ? p.name : id
    const version =
      typeof p.version === 'string' && p.version.trim() !== '' ? p.version.trim() : '—'
    orgRecords.push({ id, kind: 'preset', name, version, digest: `preset:${id}` })
  }
  const workspaceRecords: IScopedAssetRecord[] = []
  for (const m of asRecords(catalog.materials)) {
    const id = typeof m.id === 'string' ? m.id : ''
    if (id === '') continue
    const name = typeof m.name === 'string' && m.name !== '' ? m.name : id
    const version =
      typeof m.version === 'string' && m.version.trim() !== '' ? m.version.trim() : '—'
    workspaceRecords.push({ id, kind: 'part', name, version, digest: `mat:${id}` })
  }
  const projectRecords: IScopedAssetRecord[] = []
  const rawMap = catalog.projectMap as
    | { readonly nodes?: readonly Record<string, unknown>[] }
    | null
    | undefined
  for (const node of Array.isArray(rawMap?.nodes) ? rawMap.nodes : []) {
    const kind = toKind(node.kind)
    const id = typeof node.id === 'string' ? node.id : ''
    if (kind === undefined || id === '') continue
    const rawUnitId = typeof node.label === 'string' && node.label !== '' ? node.label : id
    const resolved = resolvePartDisplayInfo(
      { id: rawUnitId, title: node.title as ILocalizedText | undefined },
      locale
    )
    const extra = typeof node.path === 'string' ? { path: node.path } : {}
    projectRecords.push({
      id: rawUnitId,
      kind,
      name: resolved.label,
      version: 'local',
      digest: `local:${kind}:${rawUnitId}`,
      ...extra
    })
  }
  /** Stored governance assets of the open place. */
  const overrides = collectGovernanceOverrides(catalog.governance, place)
  orgRecords.push(...overrides.org)
  workspaceRecords.push(...overrides.workspace)
  projectRecords.push(...overrides.project)
  return { orgRecords, workspaceRecords, projectRecords, governanceKeys: overrides.keys }
}

export default defineHelper({})
