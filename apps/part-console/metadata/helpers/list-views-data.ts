/**
 * Declared helper unit (`defineHelper`): pure filter, normalization, slug derivation, and form
 * submission helpers for console list and settings views.
 */
import type { FormEvent } from 'react'
import { defineHelper } from '@migaia/part-host'
import { formatTenantName, parseMePayload } from './shell-data.ts'

/** One build record rendered in the builds & environments view. */
export type IBuildRow = {
  readonly id?: string
  readonly status?: string
  readonly env?: string
  readonly createdAt?: string | number
  readonly logs?: string
  readonly version?: string
  readonly actor?: string
}

/** One project preset entry. */
export type IPresetRow = {
  readonly id?: string
  readonly name?: string
  readonly version?: string
  readonly scope?: string
}

/** One named version row displayed in the history table. */
export type IVersionRow = {
  readonly id?: string
  readonly name?: string
  readonly hash?: string
  readonly createdAt?: string | number
}

/** One tenant member entry. */
export type IMemberRow = {
  readonly id?: string
  readonly email?: string
  readonly displayName?: string
  readonly role?: string
  readonly status?: string
}

/** One shared material library entry. */
export type IMaterialRow = {
  readonly id?: string
  readonly name?: string
  readonly scope?: string
  readonly kind?: string
}

/** One project asset row displayed in the assets table. */
export type IAssetRow = {
  readonly name?: string
  readonly hash?: string
  readonly size?: number
}

/** One resource or model entry displayed in the data table. */
export type IDataUnitRow = {
  readonly id?: string
  readonly kind?: string
  readonly summary?: string
}

/** One local development email entry in the outbox. */
export type IOutboxRow = {
  readonly id?: string
  readonly to?: string
  readonly subject?: string
  readonly kind?: string
}

/** Classifies a raw build status into a normalized filter bucket. */
export function normalizeBuildBucket(status?: string): 'success' | 'failed' | 'running' {
  const s = (status ?? '').toLowerCase()
  if (s.includes('fail') || s.includes('err')) return 'failed'
  if (s.includes('run') || s.includes('queue') || s.includes('pend')) return 'running'
  return 'success'
}

/** Resolves human project display name from `catalog.projects`, falling back to `projectId`. */
export function resolveBuildProjectTitle(projectsRaw: unknown, projectId: string): string {
  if (!Array.isArray(projectsRaw)) return projectId
  for (const item of projectsRaw) {
    const rec = item as Record<string, unknown>
    if (rec.id === projectId && typeof rec.title === 'string' && rec.title.trim() !== '') {
      return rec.title.trim()
    }
  }
  return projectId
}

/** Filters build rows by search text and active status bucket in O(n). */
export function filterBuildRows(rows: readonly IBuildRow[], query: string, bucket: string): readonly IBuildRow[] {
  const q = query.trim().toLowerCase()
  return rows.filter((row) => {
    if (bucket !== 'all' && normalizeBuildBucket(row.status) !== bucket) return false
    if (q === '') return true
    return `${row.id ?? ''} ${row.status ?? ''} ${row.env ?? ''} ${row.version ?? ''}`.toLowerCase().includes(q)
  })
}

/** Derives a lowercase preset identifier slug from a display name. */
export function derivePresetSlug(name: string): string {
  const ascii = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '')
  return ascii.length >= 2 ? ascii : 'custom-preset'
}

/** Filters presets by search query in O(n). */
export function filterPresets(rows: readonly IPresetRow[], query: string): readonly IPresetRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  return rows.filter((row) => `${row.id ?? ''} ${row.name ?? ''} ${row.scope ?? ''}`.toLowerCase().includes(q))
}

/** Filters version rows by search query in O(n). */
export function filterVersions(rows: readonly IVersionRow[], query: string): readonly IVersionRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  return rows.filter((row) => `${row.name ?? ''} ${row.id ?? ''} ${row.hash ?? ''}`.toLowerCase().includes(q))
}

/** Ensures the owner / current user row is always present in the members list. */
export function mergeCurrentUserMember(
  rawMembers: readonly IMemberRow[],
  meRaw: unknown,
  emailProp?: string,
  displayNameProp?: string
): readonly IMemberRow[] {
  const me = parseMePayload(meRaw)
  const email = (emailProp || me.userEmail || '').trim()
  const displayName = (displayNameProp || me.userDisplayName || '').trim()
  if (email === '' && displayName === '') return rawMembers
  const exists = rawMembers.some(
    (m) => (email !== '' && m.email === email) || (me.userId !== '' && m.id === me.userId)
  )
  if (exists) return rawMembers
  return [{ id: me.userId || email, email, displayName: displayName || email, role: 'owner', status: 'active' }, ...rawMembers]
}

/** Filters member rows by search text and role in O(n). */
export function filterMembers(rows: readonly IMemberRow[], query: string, role: string): readonly IMemberRow[] {
  const q = query.trim().toLowerCase()
  return rows.filter((row) => {
    if (role !== 'all' && (row.role ?? 'member') !== role) return false
    if (q === '') return true
    return `${row.email ?? ''} ${row.displayName ?? ''} ${row.role ?? ''}`.toLowerCase().includes(q)
  })
}

/** Filters material rows by search query and scope in O(n). */
export function filterMaterials(rows: readonly IMaterialRow[], query: string, scope: string): readonly IMaterialRow[] {
  const q = query.trim().toLowerCase()
  return rows.filter((row) => {
    if (scope !== 'all' && (row.scope ?? 'workspace') !== scope) return false
    if (q === '') return true
    return `${row.id ?? ''} ${row.name ?? ''} ${row.scope ?? ''} ${row.kind ?? ''}`.toLowerCase().includes(q)
  })
}

/** Filters asset rows by filename or hash in O(n). */
export function filterAssets(rows: readonly IAssetRow[], query: string): readonly IAssetRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  return rows.filter((row) => `${row.name ?? ''} ${row.hash ?? ''}`.toLowerCase().includes(q))
}

/** Filters data unit rows by id, kind, or summary in O(n). */
export function filterDataUnits(rows: readonly IDataUnitRow[], query: string): readonly IDataUnitRow[] {
  const q = query.trim().toLowerCase()
  if (q === '') return rows
  return rows.filter((row) => `${row.id ?? ''} ${row.kind ?? ''} ${row.summary ?? ''}`.toLowerCase().includes(q))
}

/** Copies `{ "$asset": "<hash>" }` to clipboard when available. */
export function copyAssetBinding(hash: string, setCopiedHash: (hash: string) => void): void {
  const snippet = JSON.stringify({ $asset: hash })
  if (typeof globalThis.navigator === 'object' && globalThis.navigator.clipboard !== undefined) {
    void globalThis.navigator.clipboard.writeText(snippet).catch(() => undefined)
  }
  setCopiedHash(hash)
}

/** Resolves the current tenant's display name to prefill Tenant Settings without suffix heuristics. */
export function resolveSettingsTenantName(
  meRaw: unknown,
  tenantId: string,
  displayName: string,
  email: string,
  locale: string
): string {
  const me = parseMePayload(meRaw)
  const userName = (displayName || me.userDisplayName || email || me.userEmail || '').trim()
  const matched = me.tenants.find((t) => t.id === tenantId)
  return formatTenantName(matched, tenantId, userName, locale)
}

/** Submits a single-field form when `value` is non-empty. */
export function submitSimpleForm(event: FormEvent<HTMLFormElement>, value: string, onSubmit?: () => void): void {
  event.preventDefault()
  if (value.trim() === '') return
  onSubmit?.()
}

export default defineHelper({})
