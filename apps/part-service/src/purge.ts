import { addHolder } from './assets.ts'
import { LibraryKey } from './libraries.ts'
import type { IProjectRef } from './project-core.ts'
import { prefixOf } from './project-core.ts'
import type { IAssetRecord, IProjectRecord } from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Days a deleted project or workspace can be restored before the scheduled purge removes it. */
export const PURGE_DAYS = 30

/** Purge time of something deleted at `now` (both ISO). */
export function purgeTimeFrom(now: string): string {
  return new Date(Date.parse(now) + PURGE_DAYS * 86400000).toISOString()
}

/**
 * Deletes every key of a project (drafts, history, project tree, builds, asset records and the
 * project record), its conflict and project index entries, and its asset record holders. Returns
 * the asset hashes whose bytes may now be collectable.
 */
export async function purgeProject(
  tx: ICatalogKv,
  tenant: string,
  workspace: string,
  project: string
): Promise<string[]> {
  /** Project. */
  const ref: IProjectRef = { tenant, workspace, project }
  /** Prefix. */
  const prefix = prefixOf(ref)
  /** Hashes to check. */
  const hashes = new Set<string>()
  for (const entry of await tx.scan<string>(StoreKey.p.byteIndexPrefix(prefix))) {
    await tx.removeBytes(entry.value)
  }
  for (const entry of await tx.scan<IAssetRecord>(StoreKey.p.assetPrefix(prefix))) {
    if (entry.value.deleted !== true) await addHolder(tx, tenant, entry.value.hash, -1)
    hashes.add(entry.value.hash)
  }
  /** Record; an organization library is also found through a tenant-wide pointer. */
  const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefix))
  if (record?.kind === 'library' && record.libraryScope === 'tenant')
    await tx.remove(LibraryKey.tenantIndex(tenant, project))
  await tx.removePrefix(`${prefix}/`)
  await tx.remove(StoreKey.org.conflict(tenant, workspace, project))
  await tx.remove(StoreKey.projectIndex(tenant, workspace, project))
  return [...hashes]
}
