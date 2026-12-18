import { PrincipalKind } from '@migaia/part-contract/commands'
import { removeWorkspaceAssets } from './governance.ts'
import { removeAgentTokens, removeAgentTokensIn } from './identity/agents.ts'
import { removeWorkspaceGrants } from './identity/grants.ts'
import { dropInvitedAccess } from './identity/invites.ts'
import { removePersonalTokensIn } from './identity/personal-tokens.ts'
import type { IDeletedWorkspaceRecord, IInviteRecord } from './identity/types.ts'
import { removeWorkspacePresets } from './presets/index.ts'
import { type IProjectRef, prefixOf } from './project-core.ts'
import { purgeProject } from './purge.ts'
import type { IProjectRecord } from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** A project of a tenant with its stored record. */
export type ITenantProject = { readonly ref: IProjectRef; readonly record: IProjectRecord }

/** Last key segment below `prefix`, decoded (`<prefix><seg>` or `<prefix><seg>/...`). */
function segmentAfter(key: string, prefix: string): string {
  return decodeURIComponent(key.slice(prefix.length).split('/')[0] as string)
}

/** Workspace ids of a tenant, live ones first, then deleted ones; one scan of each. */
async function workspacesOf(tx: ICatalogKv, tenant: string): Promise<string[]> {
  /** Ids. */
  const ids: string[] = []
  for (const prefix of [
    StoreKey.tenant.workspacePrefix(tenant),
    StoreKey.tenant.deletedWorkspacePrefix(tenant)
  ])
    for (const entry of await tx.scan(prefix)) ids.push(segmentAfter(entry.key, prefix))
  return ids
}

/** Every project of a workspace (live or waiting for purge) with its record. */
export async function workspaceProjects(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<ITenantProject[]> {
  /** Collected projects. */
  const projects: ITenantProject[] = []
  /** Index prefix. */
  const prefix = StoreKey.projectIndexPrefix(tenant, workspace)
  for (const entry of await tx.scan(prefix)) {
    /** Reference. */
    const ref: IProjectRef = { tenant, workspace, project: segmentAfter(entry.key, prefix) }
    /** Record; an index entry without one has nothing left to purge. */
    const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefixOf(ref)))
    if (record !== undefined) projects.push({ ref, record })
  }
  return projects
}

/**
 * Every project of a tenant (live or waiting for purge) with its record: one scan of the workspace
 * records, one scan of each workspace's project index and one read per project.
 */
export async function tenantProjects(tx: ICatalogKv, tenant: string): Promise<ITenantProject[]> {
  /** Collected projects. */
  const projects: ITenantProject[] = []
  for (const workspace of await workspacesOf(tx, tenant))
    for (const project of await workspaceProjects(tx, tenant, workspace)) projects.push(project)
  return projects
}

/** Projects of `projects` that are not deleted. */
export function liveCount(projects: readonly ITenantProject[]): number {
  /** Count. */
  let live = 0
  for (const project of projects) if (project.record.deletedAt === undefined) live += 1
  return live
}

/**
 * Purges projects waiting for purge now and drops their purge queue entries. Returns the asset
 * hashes whose bytes may now be collectable.
 */
export async function purgeDeletedProjects(
  tx: ICatalogKv,
  projects: readonly ITenantProject[]
): Promise<ReadonlySet<string>> {
  /** Hashes to check. */
  const hashes = new Set<string>()
  for (const { ref, record } of projects) {
    for (const hash of await purgeProject(tx, ref.tenant, ref.workspace, ref.project))
      hashes.add(hash)
    if (record.purgeAt !== undefined)
      await tx.remove(StoreKey.purgeQueue(record.purgeAt, ref.tenant, ref.workspace, ref.project))
  }
  return hashes
}

/**
 * Removes the tenant's agents: their global token records and principal records. Agents are found
 * through their token index and grants, the tenant keys that name them.
 */
async function removeAgents(tx: ICatalogKv, tenant: string): Promise<void> {
  /** Agent ids. */
  const agents = new Set<string>()
  for (const prefix of [
    StoreKey.tenant.agentTokenByAllPrefix(tenant),
    StoreKey.tenant.grantKindPrefix(tenant, PrincipalKind.agent)
  ])
    for (const entry of await tx.scan(prefix)) agents.add(segmentAfter(entry.key, prefix))
  for (const agent of agents) {
    await removeAgentTokens(tx, tenant, agent)
    await tx.remove(StoreKey.identity.principal(PrincipalKind.agent, agent))
  }
}

/** Removes the global token keys of the tenant's invitations. */
async function removeInviteTokens(tx: ICatalogKv, tenant: string): Promise<void> {
  for (const entry of await tx.scan<IInviteRecord>(StoreKey.tenant.invitePrefix(tenant)))
    await tx.remove(StoreKey.identity.inviteToken(entry.value.tokenHash))
}

/**
 * Removes the byte values the tenant owns outside project prefixes: asset blobs (every hash that
 * ever had a holder counter) and indexed bytes of tenant and workspace material scopes.
 */
async function removeTenantBytes(tx: ICatalogKv, tenant: string): Promise<void> {
  /** Holder counter prefix. */
  const holders = StoreKey.org.assetHoldersPrefix(tenant)
  for (const entry of await tx.scan(holders))
    await tx.removeBytes(StoreKey.org.assetBlob(tenant, entry.key.slice(holders.length)))
  for (const scope of [
    StoreKey.tenant.scope(tenant),
    ...(await workspacesOf(tx, tenant)).map((w) => StoreKey.workspaceScope(tenant, w))
  ])
    await removeIndexedBytes(tx, scope)
}

/** Removes the byte values indexed below `scope`. */
async function removeIndexedBytes(tx: ICatalogKv, scope: string): Promise<void> {
  for (const entry of await tx.scan<string>(StoreKey.p.byteIndexPrefix(scope)))
    await tx.removeBytes(entry.value)
}

/**
 * Removes a workspace whose projects are gone: its grants, the tokens limited to it, the access
 * pending invitations promise on it, its governance assets, its presets, its materials with their
 * bytes and its record. The organization's audit log keeps its entries.
 */
export async function removeWorkspaceData(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  /** Workspace key prefix. */
  const scope = StoreKey.workspaceScope(tenant, workspace)
  await removeWorkspaceGrants(tx, tenant, workspace)
  await removeAgentTokensIn(tx, tenant, workspace)
  await removePersonalTokensIn(tx, tenant, workspace)
  await dropInvitedAccess(tx, tenant, workspace)
  await removeWorkspaceAssets(tx, tenant, workspace)
  await removeWorkspacePresets(tx, tenant, workspace)
  await removeIndexedBytes(tx, scope)
  await tx.removePrefix(`${scope}/`)
  await tx.remove(StoreKey.tenant.deletedWorkspace(tenant, workspace))
}

/**
 * Removes everything of a tenant that its members' removal leaves: agents, invitation tokens, byte
 * values, every `t/<tenant>/` key and the org record. Members must be removed first.
 */
export async function removeTenantData(tx: ICatalogKv, tenant: string): Promise<void> {
  await removeAgents(tx, tenant)
  await removeInviteTokens(tx, tenant)
  await removeTenantBytes(tx, tenant)
  for (const entry of await tx.scan<IDeletedWorkspaceRecord>(
    StoreKey.tenant.deletedWorkspacePrefix(tenant)
  ))
    await tx.remove(StoreKey.workspacePurgeQueue(entry.value.purgeAt, tenant, entry.value.id))
  await tx.removePrefix(`${StoreKey.tenant.scope(tenant)}/`)
  await tx.remove(StoreKey.identity.principal(PrincipalKind.org, tenant))
  /** Dev Demo registry; dropped when it names this tenant. */
  const demo = await tx.json<{ readonly tenantId?: string }>(StoreKey.identity.demoTenant)
  if (demo?.tenantId === tenant) await tx.remove(StoreKey.identity.demoTenant)
}
