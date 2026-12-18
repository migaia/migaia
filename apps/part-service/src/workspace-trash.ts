import { CatalogFailure, Code } from './failure.ts'
import { countWorkspaceAssets, removeWorkspaceAssets } from './governance.ts'
import { countAgentTokensIn, removeAgentTokensIn } from './identity/agents.ts'
import type { IDemoTenantRecord } from './identity/demo-access.ts'
import { removeWorkspaceGrants } from './identity/grants.ts'
import { dropInvitedAccess } from './identity/invites.ts'
import { countPersonalTokensIn, removePersonalTokensIn } from './identity/personal-tokens.ts'
import type { IDeletedWorkspaceRecord, IWorkspaceRecord } from './identity/types.ts'
import { countWorkspacePresets, removeWorkspacePresets } from './presets/index.ts'
import { prefixOf } from './project-core.ts'
import { confirmFailure, purgeTimeFrom } from './purge.ts'
import { type IStepTable, REMOVAL, runSteps, WORKSPACE_REMOVAL } from './service-rules.ts'
import type { ICatalogKv } from './store.ts'
import {
  liveCount,
  purgeDeletedProjects,
  removeIndexedBytes,
  workspaceProjects
} from './tenant-delete.ts'
import { IdentityText, StoreKey } from './text.ts'

/**
 * Deleted workspaces. Deleting moves the workspace record out of the place every reader looks, so
 * the workspace, its access and its tokens stop working at once while nothing of it is lost.
 * Restoring moves the record back; the scheduled purge later removes everything. What happens, in
 * which order, is listed in the `workspace-removal` rules; this module holds one function per
 * step.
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

/** Step names of one list in the `workspace-removal` rules. */
type IWorkspaceStep<A extends keyof typeof WORKSPACE_REMOVAL> =
  (typeof WORKSPACE_REMOVAL)[A]['steps'][number]

/** A workspace being deleted or restored. */
type IWorkspaceChange = {
  readonly tx: ICatalogKv
  readonly tenant: string
  readonly record: IWorkspaceRecord
  /** Purge time (ISO). */
  readonly purgeAt: string
}

/** A workspace being deleted, with who deletes it. */
type IWorkspaceDelete = IWorkspaceChange & { readonly deletedBy: string; readonly now: string }

/** A workspace about to be deleted, and the id typed to confirm it. */
type IWorkspaceDeleteRequest = {
  readonly tx: ICatalogKv
  readonly tenant: string
  readonly workspace: string
  readonly confirm: string
}

/** What each refusal of a workspace delete checks. */
const DELETE_REFUSALS: IStepTable<
  (typeof WORKSPACE_REMOVAL)['delete']['refuse'][number],
  IWorkspaceDeleteRequest
> = {
  'name-not-typed': ({ workspace, confirm }) => {
    if (confirm !== workspace) throw confirmFailure(IdentityText.workspaceConfirmMismatch)
  },
  'projects-left': async ({ tx, tenant, workspace }) => {
    /** Live project count. */
    const live = liveCount(await workspaceProjects(tx, tenant, workspace))
    if (live > 0) throw new CatalogFailure(Code.workspaceNotEmpty, { extra: { projects: live } })
  }
}

/** What each step of a workspace delete does. */
const DELETE_STEPS: IStepTable<IWorkspaceStep<'delete'>, IWorkspaceDelete> = {
  'keep-record': ({ tx, tenant, record, now, deletedBy, purgeAt }) =>
    tx.put(StoreKey.tenant.deletedWorkspace(tenant, record.id), {
      ...record,
      deletedAt: now,
      deletedBy,
      purgeAt
    } satisfies IDeletedWorkspaceRecord),
  hide: ({ tx, tenant, record }) => tx.remove(StoreKey.tenant.workspace(tenant, record.id)),
  'schedule-purge': ({ tx, tenant, record, purgeAt }) =>
    tx.put(StoreKey.workspacePurgeQueue(purgeAt, tenant, record.id), {}),
  'leave-demo': ({ tx, tenant, record }) => listInDemo(tx, tenant, record.id, false)
}

/** What each step of a workspace restore does. */
const RESTORE_STEPS: IStepTable<IWorkspaceStep<'restore'>, IWorkspaceChange> = {
  show: ({ tx, tenant, record }) => tx.put(StoreKey.tenant.workspace(tenant, record.id), record),
  'drop-kept-record': ({ tx, tenant, record }) => dropKeptRecord(tx, tenant, record.id),
  'cancel-purge': ({ tx, tenant, record, purgeAt }) =>
    tx.remove(StoreKey.workspacePurgeQueue(purgeAt, tenant, record.id)),
  'join-demo': ({ tx, tenant, record }) => listInDemo(tx, tenant, record.id, true)
}

/** A workspace being purged. */
type IWorkspacePurge = {
  readonly tx: ICatalogKv
  readonly tenant: string
  readonly workspace: string
  /** Asset hashes whose bytes may be collectable afterwards. */
  readonly hashes: Set<string>
}

/** What each step of a workspace purge removes. The organization's audit log keeps its entries. */
const PURGE_STEPS: IStepTable<IWorkspaceStep<'purge'>, IWorkspacePurge> = {
  projects: async ({ tx, tenant, workspace, hashes }) =>
    purgeDeletedProjects(tx, await workspaceProjects(tx, tenant, workspace), hashes),
  access: ({ tx, tenant, workspace }) => removeWorkspaceGrants(tx, tenant, workspace),
  'agent-tokens': ({ tx, tenant, workspace }) => removeAgentTokensIn(tx, tenant, workspace),
  'personal-tokens': ({ tx, tenant, workspace }) => removePersonalTokensIn(tx, tenant, workspace),
  'invited-access': ({ tx, tenant, workspace }) => dropInvitedAccess(tx, tenant, workspace),
  materials: ({ tx, tenant, workspace }) => removeWorkspaceAssets(tx, tenant, workspace),
  presets: ({ tx, tenant, workspace }) => removeWorkspacePresets(tx, tenant, workspace),
  files: ({ tx, tenant, workspace }) =>
    removeIndexedBytes(tx, StoreKey.workspaceScope(tenant, workspace)),
  'remaining-keys': ({ tx, tenant, workspace }) =>
    tx.removePrefix(`${StoreKey.workspaceScope(tenant, workspace)}/`),
  'kept-record': ({ tx, tenant, workspace }) => dropKeptRecord(tx, tenant, workspace)
}

/** Removes the record kept of a deleted workspace. */
function dropKeptRecord(tx: ICatalogKv, tenant: string, workspace: string): Promise<unknown> {
  return Promise.resolve(tx.remove(StoreKey.tenant.deletedWorkspace(tenant, workspace)))
}

/** Throws when deleting the workspace is refused. */
export function refuseWorkspaceDelete(request: IWorkspaceDeleteRequest): Promise<void> {
  return runSteps(WORKSPACE_REMOVAL.delete.refuse, DELETE_REFUSALS, request)
}

/** Deletes a workspace: it can be restored until its purge time. */
export function trashWorkspace(
  tx: ICatalogKv,
  tenant: string,
  record: IWorkspaceRecord,
  deletedBy: string,
  now: string
): Promise<void> {
  return runSteps(WORKSPACE_REMOVAL.delete.steps, DELETE_STEPS, {
    tx,
    tenant,
    record,
    deletedBy,
    now,
    purgeAt: purgeTimeFrom(now)
  })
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
  await runSteps(WORKSPACE_REMOVAL.restore.steps, RESTORE_STEPS, { tx, tenant, record, purgeAt })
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
  const hashes = new Set<string>()
  await runSteps(WORKSPACE_REMOVAL.purge.steps, PURGE_STEPS, { tx, tenant, workspace, hashes })
  return hashes
}

/**
 * What a workspace holds besides its live projects, and how long it is kept after a delete
 * (`org.workspaceContents`).
 */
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
    keepDays: REMOVAL.keepDays,
    deletedProjects: projects.length - liveCount(projects),
    materials: materials.length + (await countWorkspaceAssets(kv, tenant, workspace)),
    presets: await countWorkspacePresets(kv, tenant, workspace),
    members: members.size,
    tokens:
      (await countAgentTokensIn(kv, tenant, workspace)) +
      (await countPersonalTokensIn(kv, tenant, workspace))
  }
}
