import { PrincipalKind } from '@migaia/part-contract/commands'
import { removeAgentTokens } from './identity/agents.ts'
import type { IInviteRecord } from './identity/types.ts'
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

/** Workspace ids of a tenant, in key order; one scan of its workspace records. */
async function workspacesOf(tx: ICatalogKv, tenant: string): Promise<string[]> {
  /** Prefix. */
  const prefix = StoreKey.tenant.workspacePrefix(tenant)
  return (await tx.scan(prefix)).map((entry) => segmentAfter(entry.key, prefix))
}

/**
 * Every project of a tenant (live or waiting for purge) with its record: one scan of the workspace
 * records, one scan of each workspace's project index and one read per project.
 */
export async function tenantProjects(tx: ICatalogKv, tenant: string): Promise<ITenantProject[]> {
  /** Collected projects. */
  const projects: ITenantProject[] = []
  for (const workspace of await workspacesOf(tx, tenant)) {
    /** Index prefix. */
    const prefix = StoreKey.projectIndexPrefix(tenant, workspace)
    for (const entry of await tx.scan(prefix)) {
      /** Reference. */
      const ref: IProjectRef = { tenant, workspace, project: segmentAfter(entry.key, prefix) }
      /** Record; an index entry without one has nothing left to purge. */
      const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefixOf(ref)))
      if (record !== undefined) projects.push({ ref, record })
    }
  }
  return projects
}

/** Purges projects waiting for purge now and drops their purge queue entries. */
export async function purgeDeletedProjects(
  tx: ICatalogKv,
  projects: readonly ITenantProject[]
): Promise<void> {
  for (const { ref, record } of projects) {
    await purgeProject(tx, ref.tenant, ref.workspace, ref.project)
    if (record.purgeAt !== undefined)
      await tx.remove(StoreKey.purgeQueue(record.purgeAt, ref.tenant, ref.workspace, ref.project))
  }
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
    for (const entry of await tx.scan<string>(StoreKey.p.byteIndexPrefix(scope)))
      await tx.removeBytes(entry.value)
}

/**
 * Removes everything of a tenant that its members' removal leaves: agents, invitation tokens, byte
 * values, every `t/<tenant>/` key and the org record. Members must be removed first.
 */
export async function removeTenantData(tx: ICatalogKv, tenant: string): Promise<void> {
  await removeAgents(tx, tenant)
  await removeInviteTokens(tx, tenant)
  await removeTenantBytes(tx, tenant)
  await tx.removePrefix(`${StoreKey.tenant.scope(tenant)}/`)
  await tx.remove(StoreKey.identity.principal(PrincipalKind.org, tenant))
  /** Dev Demo registry; dropped when it names this tenant. */
  const demo = await tx.json<{ readonly tenantId?: string }>(StoreKey.identity.demoTenant)
  if (demo?.tenantId === tenant) await tx.remove(StoreKey.identity.demoTenant)
}
