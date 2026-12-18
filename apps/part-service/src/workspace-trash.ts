import { countWorkspaceAssets } from './governance.ts'
import type { IDemoTenantRecord } from './identity/demo-access.ts'
import { countAgentTokensIn } from './identity/agents.ts'
import { countPersonalTokensIn } from './identity/personal-tokens.ts'
import type { IDeletedWorkspaceRecord, IWorkspaceRecord } from './identity/types.ts'
import { countWorkspacePresets } from './presets/index.ts'
import { prefixOf } from './project-core.ts'
import { purgeTimeFrom } from './purge.ts'
import type { ICatalogKv } from './store.ts'
import {
  liveCount,
  purgeDeletedProjects,
  removeWorkspaceData,
  workspaceProjects
} from './tenant-delete.ts'
import { StoreKey } from './text.ts'

/**
 * Deleted workspaces. Deleting moves the workspace record out of the place every reader looks, so
 * the workspace, its access and its tokens stop working at once while nothing of it is lost.
 * Restoring moves the record back; the scheduled purge removes everything after 30 days.
 */

/**
 * Queue keys held while a workspace is deleted, restored or purged: the tenant's (materials and
 * presets are written there), the workspace's and every project's, so a running build or tree push
 * finishes first.
 */
export async function workspaceQueueKeys(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<string[]> {
  /** Projects, live or waiting for purge. */
  const projects = await workspaceProjects(kv, tenant, workspace)
  return [
    StoreKey.tenant.scope(tenant),
    StoreKey.workspaceScope(tenant, workspace),
    ...projects.map(({ ref }) => prefixOf(ref))
  ]
}

/** Adds the workspace to, or takes it out of, the dev Demo registry when that names the tenant. */
async function listInDemo(
  tx: ICatalogKv,
  tenant: string,
  workspace: string,
  listed: boolean
): Promise<void> {
  /** Dev Demo registry, which lists the workspaces visitors may read. */
  const demo = await tx.json<IDemoTenantRecord>(StoreKey.identity.demoTenant)
  if (demo?.tenantId !== tenant) return
  /** Registry without the workspace. */
  const others = demo.workspaces.filter((id) => id !== workspace)
  await tx.put(StoreKey.identity.demoTenant, {
    ...demo,
    workspaces: listed ? [...others, workspace] : others
  })
}

/** Hides a workspace and queues its purge. */
export async function trashWorkspace(
  tx: ICatalogKv,
  tenant: string,
  record: IWorkspaceRecord,
  deletedBy: string,
  now: string
): Promise<void> {
  /** Purge time. */
  const purgeAt = purgeTimeFrom(now)
  await tx.put(StoreKey.tenant.deletedWorkspace(tenant, record.id), {
    ...record,
    deletedAt: now,
    deletedBy,
    purgeAt
  } satisfies IDeletedWorkspaceRecord)
  await tx.remove(StoreKey.tenant.workspace(tenant, record.id))
  await tx.put(StoreKey.workspacePurgeQueue(purgeAt, tenant, record.id), {})
  await listInDemo(tx, tenant, record.id, false)
}

/** Brings a deleted workspace back; returns its record. */
export async function restoreWorkspace(
  tx: ICatalogKv,
  tenant: string,
  deleted: IDeletedWorkspaceRecord,
  now: string
): Promise<IWorkspaceRecord> {
  /** Record without delete marks. */
  const { deletedAt: _at, deletedBy: _by, purgeAt, ...rest } = deleted
  /** Restored record. */
  const record: IWorkspaceRecord = { ...rest, updatedAt: now, version: rest.version + 1 }
  await tx.put(StoreKey.tenant.workspace(tenant, record.id), record)
  await tx.remove(StoreKey.tenant.deletedWorkspace(tenant, record.id))
  await tx.remove(StoreKey.workspacePurgeQueue(purgeAt, tenant, record.id))
  await listInDemo(tx, tenant, record.id, true)
  return record
}

/** Deleted workspaces of a tenant, in key order. */
export async function deletedWorkspaces(
  kv: ICatalogKv,
  tenant: string
): Promise<IDeletedWorkspaceRecord[]> {
  return (
    await kv.scan<IDeletedWorkspaceRecord>(StoreKey.tenant.deletedWorkspacePrefix(tenant))
  ).map((entry) => entry.value)
}

/**
 * Removes a deleted workspace and all it holds. Returns the asset hashes whose bytes may now be
 * collectable.
 */
export async function purgeWorkspace(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<ReadonlySet<string>> {
  /** Asset hashes of the purged projects. */
  const hashes = await purgeDeletedProjects(tx, await workspaceProjects(tx, tenant, workspace))
  await removeWorkspaceData(tx, tenant, workspace)
  return hashes
}

/** What a workspace holds besides its live projects (`org.workspaceContents`). */
export async function workspaceContents(kv: ICatalogKv, tenant: string, workspace: string) {
  /** Projects, live or waiting for purge. */
  const projects = await workspaceProjects(kv, tenant, workspace)
  /** Holders of access, as `<kind>/<principal>`; one may hold several grants. */
  const members = new Set<string>()
  for (const prefix of [
    StoreKey.tenant.grantScopeWorkspacePrefix(tenant, workspace),
    StoreKey.tenant.grantScopeProjectsPrefix(tenant, workspace)
  ])
    for (const entry of await kv.scan(prefix)) members.add(entry.key.split('/').slice(-2).join('/'))
  /** Materials of the workspace's own scope. */
  const materials = await kv.scan(
    StoreKey.mat.recordPrefix(StoreKey.workspaceScope(tenant, workspace))
  )
  return {
    deletedProjects: projects.length - liveCount(projects),
    materials: materials.length + (await countWorkspaceAssets(kv, tenant, workspace)),
    presets: await countWorkspacePresets(kv, tenant, workspace),
    members: members.size,
    tokens:
      (await countAgentTokensIn(kv, tenant, workspace)) +
      (await countPersonalTokensIn(kv, tenant, workspace))
  }
}
