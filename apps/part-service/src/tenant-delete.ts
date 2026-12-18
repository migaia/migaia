import { PrincipalKind } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from './failure.ts'
import { removeAgentTokens } from './identity/agents.ts'
import { readUser } from './identity/principals.ts'
import type { ITenantInfo } from './identity/tenants.ts'
import type { IDeletedWorkspaceRecord, IInviteRecord } from './identity/types.ts'
import { type IProjectRef, prefixOf } from './project-core.ts'
import { confirmFailure, purgeProject } from './purge.ts'
import type { IProjectRecord } from './records.ts'
import { type IStepTable, ORGANIZATION_REMOVAL, runSteps } from './service-rules.ts'
import type { ICatalogKv } from './store.ts'
import { IdentityText, StoreKey } from './text.ts'

/**
 * Deleting an organization, and the project lookups that deleting a workspace shares with it. What
 * a delete does, in which order, is listed in the `organization-removal` rules; this module holds
 * one function per step.
 */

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
 * Purges projects waiting for purge now. Adds the asset hashes whose bytes may now be collectable
 * to `hashes`.
 */
export async function purgeDeletedProjects(
  tx: ICatalogKv,
  projects: readonly ITenantProject[],
  hashes: Set<string>
): Promise<void> {
  for (const { ref } of projects) for (const hash of await purgeProject(tx, ref)) hashes.add(hash)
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
export async function removeIndexedBytes(tx: ICatalogKv, scope: string): Promise<void> {
  for (const entry of await tx.scan<string>(StoreKey.p.byteIndexPrefix(scope)))
    await tx.removeBytes(entry.value)
}

/** Removes the purge queue entries of the tenant's deleted workspaces. */
async function cancelWorkspacePurges(tx: ICatalogKv, tenant: string): Promise<void> {
  for (const entry of await tx.scan<IDeletedWorkspaceRecord>(
    StoreKey.tenant.deletedWorkspacePrefix(tenant)
  ))
    await tx.remove(StoreKey.workspacePurgeQueue(entry.value.purgeAt, tenant, entry.value.id))
}

/** Drops the dev Demo registry when it names this tenant. */
async function dropDemoOf(tx: ICatalogKv, tenant: string): Promise<void> {
  /** Dev Demo registry. */
  const demo = await tx.json<{ readonly tenantId?: string }>(StoreKey.identity.demoTenant)
  if (demo?.tenantId === tenant) await tx.remove(StoreKey.identity.demoTenant)
}

/** An organization about to be deleted. */
type ITenantDelete = {
  readonly tx: ICatalogKv
  readonly tenant: ITenantInfo
  /** Name typed to confirm the delete. */
  readonly confirm: string
  /** Takes one member's access, sessions and tokens away. */
  readonly removeMember: (member: string) => Promise<void>
}

/** What each refusal of an organization delete checks. */
const DELETE_REFUSALS: IStepTable<
  (typeof ORGANIZATION_REMOVAL)['delete']['refuse'][number],
  ITenantDelete
> = {
  // A promoted personal organization keeps its user's id.
  personal: async ({ tx, tenant }) => {
    if (tenant.personal || (await readUser(tx, tenant.id)) !== undefined)
      throw new CatalogFailure(Code.tenantPersonal)
  },
  'name-not-typed': ({ tenant, confirm }) => {
    if (confirm !== tenant.name) throw confirmFailure(IdentityText.tenantConfirmMismatch)
  },
  'projects-left': async ({ tx, tenant }) => {
    /** Live project count. */
    const live = liveCount(await tenantProjects(tx, tenant.id))
    if (live > 0) throw new CatalogFailure(Code.tenantNotEmpty, { extra: { projects: live } })
  }
}

/** What each step of an organization delete does. */
const DELETE_STEPS: IStepTable<
  (typeof ORGANIZATION_REMOVAL)['delete']['steps'][number],
  ITenantDelete
> = {
  // Every asset byte of the organization goes with the `files` step, so no hash is checked.
  projects: async ({ tx, tenant }) =>
    purgeDeletedProjects(tx, await tenantProjects(tx, tenant.id), new Set()),
  members: async ({ tx, tenant, removeMember }) => {
    /** Member key prefix. */
    const prefix = StoreKey.tenant.memberPrefix(tenant.id)
    for (const entry of await tx.scan(prefix))
      await removeMember(decodeURIComponent(entry.key.slice(prefix.length)))
  },
  agents: ({ tx, tenant }) => removeAgents(tx, tenant.id),
  invitations: ({ tx, tenant }) => removeInviteTokens(tx, tenant.id),
  files: ({ tx, tenant }) => removeTenantBytes(tx, tenant.id),
  'workspace-purges': ({ tx, tenant }) => cancelWorkspacePurges(tx, tenant.id),
  'remaining-keys': ({ tx, tenant }) => tx.removePrefix(`${StoreKey.tenant.scope(tenant.id)}/`),
  record: ({ tx, tenant }) => tx.remove(StoreKey.identity.principal(PrincipalKind.org, tenant.id)),
  demo: ({ tx, tenant }) => dropDemoOf(tx, tenant.id)
}

/** Deletes an organization with everything it holds, unless a rule refuses it. */
export async function deleteTenantData(request: ITenantDelete): Promise<void> {
  await runSteps(ORGANIZATION_REMOVAL.delete.refuse, DELETE_REFUSALS, request)
  await runSteps(ORGANIZATION_REMOVAL.delete.steps, DELETE_STEPS, request)
}
