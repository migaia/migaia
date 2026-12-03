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
import { CONSOLE_DEFAULT_LOCALE, type ConsoleLocale } from './preferences.ts'

function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

function toKind(raw: unknown): AssetKind | undefined {
  return typeof raw === 'string' && raw in AssetKind ? (raw as AssetKind) : undefined
}

/**
 * Collects real org, workspace, and project scoped asset records from catalog stores (zero fake
 * literals).
 */
export function collectGovernanceRecords(
  catalog: Record<string, unknown>,
  locale: ConsoleLocale = CONSOLE_DEFAULT_LOCALE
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
  for (const raw of asRecords(catalog.governance)) {
    const kind = toKind(raw.kind)
    const id = typeof raw.id === 'string' ? raw.id : ''
    if (kind === undefined || id === '') continue
    const baseVer =
      typeof raw.version === 'string' && raw.version.trim() !== '' ? raw.version.trim() : '—'
    const channel = typeof raw.channel === 'string' && raw.channel !== '' ? ` (${raw.channel})` : ''
    const name = typeof raw.name === 'string' && raw.name !== '' ? raw.name : id
    const digest = typeof raw.digest === 'string' ? raw.digest : `gov:${kind}:${id}`
    const rec: IScopedAssetRecord = { id, kind, name, version: `${baseVer}${channel}`, digest }
    if (raw.scope === 'org') orgRecords.push(rec)
    else if (raw.scope === 'workspace') workspaceRecords.push(rec)
    else projectRecords.push(rec)
  }
  return { orgRecords, workspaceRecords, projectRecords }
}

export default defineHelper({})
