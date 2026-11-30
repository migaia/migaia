/** Pure record-collection helper for the three-tier governance view. */
import { AssetKind, defineHelper, type IScopedAssetRecord } from '@migaia/part-host'
import { builtinOrgRecords, builtinWorkspaceRecords } from './gov-builtins.ts'

function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

function toKind(raw: unknown): AssetKind | undefined {
  return typeof raw === 'string' && raw in AssetKind ? (raw as AssetKind) : undefined
}

/** Collects org, workspace, and project scoped asset records from catalog stores. */
export function collectGovernanceRecords(catalog: Record<string, unknown>, locale: string) {
  const orgRecords = builtinOrgRecords(locale)
  for (const p of asRecords(catalog.presets)) {
    const id = typeof p.id === 'string' ? p.id : ''
    if (id === '') continue
    const name = typeof p.name === 'string' && p.name !== '' ? p.name : id
    const version = typeof p.version === 'string' ? p.version : '1.0.0'
    orgRecords.push({ id, kind: 'preset', name, version, digest: `sha256:preset-${id}` })
  }
  const workspaceRecords = builtinWorkspaceRecords(locale)
  for (const m of asRecords(catalog.materials)) {
    const id = typeof m.id === 'string' ? m.id : ''
    if (id === '') continue
    const name = typeof m.name === 'string' && m.name !== '' ? m.name : id
    const version = typeof m.version === 'string' ? m.version : '0.1.0'
    workspaceRecords.push({ id, kind: 'part', name, version, digest: `sha256:mat-${id}` })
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
    const name = typeof node.label === 'string' && node.label !== '' ? node.label : id
    const extra = typeof node.path === 'string' ? { path: node.path } : {}
    projectRecords.push({
      id,
      kind,
      name,
      version: 'local',
      digest: `local:${kind}:${id}`,
      ...extra
    })
  }
  for (const raw of asRecords(catalog.governance)) {
    const kind = toKind(raw.kind)
    const id = typeof raw.id === 'string' ? raw.id : ''
    if (kind === undefined || id === '') continue
    const baseVer = typeof raw.version === 'string' ? raw.version : '0.1.0'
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
