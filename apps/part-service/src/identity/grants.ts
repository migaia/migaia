import { GrantAccess } from '@migaia/part-contract/commands'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import type { IGrantRecord, IScopeShape } from './types.ts'

/** Principal kinds that hold grants. */
export type IGrantHolder = 'user' | 'agent'

/** One grant of a holder, as listed from its grant prefix. */
export type IHeldGrant = { readonly scope: IScopeShape; readonly record: IGrantRecord }

/** Key of the holder's grant on a scope. */
function grantKey(
  tenant: string,
  kind: IGrantHolder,
  principal: string,
  scope: IScopeShape
): string {
  return scope.project === undefined
    ? StoreKey.tenant.grantWorkspace(tenant, kind, principal, scope.workspace)
    : StoreKey.tenant.grantProject(tenant, kind, principal, scope.workspace, scope.project)
}

/** Reverse key of the holder's grant on a scope. */
function reverseKey(
  tenant: string,
  kind: IGrantHolder,
  principal: string,
  scope: IScopeShape
): string {
  return scope.project === undefined
    ? StoreKey.tenant.grantScopeWorkspace(tenant, scope.workspace, kind, principal)
    : StoreKey.tenant.grantScopeProject(tenant, scope.workspace, scope.project, kind, principal)
}

/** The holder's grant on exactly this scope. */
export function readGrant(
  tx: ICatalogKv,
  tenant: string,
  kind: IGrantHolder,
  principal: string,
  scope: IScopeShape
): Promise<IGrantRecord | undefined> {
  return tx.json<IGrantRecord>(grantKey(tenant, kind, principal, scope))
}

/** Adds access values to the holder's grant on a scope (union), writing both keys. */
export async function addGrant(
  tx: ICatalogKv,
  tenant: string,
  kind: IGrantHolder,
  principal: string,
  scope: IScopeShape,
  access: readonly GrantAccess[],
  grantedBy: string,
  at: string
): Promise<IGrantRecord> {
  /** Existing grant. */
  const existing = await readGrant(tx, tenant, kind, principal, scope)
  /** Union of values; the value domain has four members. */
  const values = new Set<GrantAccess>([...(existing?.access ?? []), ...access])
  /** New record. */
  const record: IGrantRecord = { access: [...values], grantedBy, at }
  await tx.put(grantKey(tenant, kind, principal, scope), record)
  await tx.put(reverseKey(tenant, kind, principal, scope), scope)
  return record
}

/** Removes one access value; deletes both keys when nothing remains. True when it was present. */
export async function removeGrantAccess(
  tx: ICatalogKv,
  tenant: string,
  kind: IGrantHolder,
  principal: string,
  scope: IScopeShape,
  access: GrantAccess
): Promise<boolean> {
  /** Existing grant. */
  const existing = await readGrant(tx, tenant, kind, principal, scope)
  if (existing === undefined || !existing.access.includes(access)) return false
  /** Remaining values. */
  const rest = existing.access.filter((value) => value !== access)
  if (rest.length === 0) {
    await tx.remove(grantKey(tenant, kind, principal, scope))
    await tx.remove(reverseKey(tenant, kind, principal, scope))
  } else await tx.put(grantKey(tenant, kind, principal, scope), { ...existing, access: rest })
  return true
}

/** Scope of a grant key relative to the holder's grant prefix (`ws/<W>` or `p/<W>/<P>`). */
function scopeOfSuffix(suffix: string): IScopeShape | undefined {
  /** Decoded parts. */
  const parts = suffix.split('/').map(decodeURIComponent)
  if (parts[0] === 'ws' && parts.length === 2) return { workspace: parts[1] as string }
  if (parts[0] === 'p' && parts.length === 3)
    return { workspace: parts[1] as string, project: parts[2] as string }
  return undefined
}

/** Every grant of a holder in a tenant, in key order; linear in its grants. */
export async function grantsOf(
  tx: ICatalogKv,
  tenant: string,
  kind: IGrantHolder,
  principal: string
): Promise<IHeldGrant[]> {
  /** Holder prefix. */
  const prefix = StoreKey.tenant.grantPrefix(tenant, kind, principal)
  /** Collected grants. */
  const grants: IHeldGrant[] = []
  for (const entry of await tx.scan<IGrantRecord>(prefix)) {
    /** Scope of the entry. */
    const scope = scopeOfSuffix(entry.key.slice(prefix.length))
    if (scope !== undefined) grants.push({ scope, record: entry.value })
  }
  return grants
}

/** Deletes every grant of a holder in a tenant (both keys); linear in its grants. */
export async function removeGrantsOf(
  tx: ICatalogKv,
  tenant: string,
  kind: IGrantHolder,
  principal: string
): Promise<void> {
  for (const grant of await grantsOf(tx, tenant, kind, principal)) {
    await tx.remove(grantKey(tenant, kind, principal, grant.scope))
    await tx.remove(reverseKey(tenant, kind, principal, grant.scope))
  }
}

/**
 * Purge side of a project: deletes every grant on it and the reverse keys, linear in the deleted
 * grants. Called by catalog-org's purge handler inside its transaction.
 */
export async function removeProjectGrants(
  tx: ICatalogKv,
  tenant: string,
  workspace: string,
  project: string
): Promise<number> {
  /** Reverse prefix of the project. */
  const prefix = StoreKey.tenant.grantScopeProjectPrefix(tenant, workspace, project)
  /** Reverse entries. */
  const entries = await tx.scan<IScopeShape>(prefix)
  for (const entry of entries) {
    /** `<kind>/<principal>` after the prefix. */
    const [kind, principal] = entry.key.slice(prefix.length).split('/').map(decodeURIComponent)
    await tx.remove(
      grantKey(tenant, kind as IGrantHolder, principal as string, { workspace, project })
    )
    await tx.remove(entry.key)
  }
  return entries.length
}

/** Deletes every grant on a workspace and on its projects, linear in the deleted grants. */
export async function removeWorkspaceGrants(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  for (const prefix of [
    StoreKey.tenant.grantScopeWorkspacePrefix(tenant, workspace),
    StoreKey.tenant.grantScopeProjectsPrefix(tenant, workspace)
  ])
    for (const entry of await tx.scan<IScopeShape>(prefix)) {
      /** The key ends in `<kind>/<principal>`; the value is the scope. */
      const [kind, principal] = entry.key.split('/').slice(-2).map(decodeURIComponent)
      await tx.remove(grantKey(tenant, kind as IGrantHolder, principal as string, entry.value))
      await tx.remove(entry.key)
    }
}

/** Holders of grants on one scope, in key order (`org.members` with a scope). */
export async function holdersOf(
  tx: ICatalogKv,
  tenant: string,
  scope: IScopeShape
): Promise<{ readonly kind: IGrantHolder; readonly principal: string }[]> {
  /** Reverse prefix of the scope. */
  const prefix =
    scope.project === undefined
      ? StoreKey.tenant.grantScopeWorkspacePrefix(tenant, scope.workspace)
      : StoreKey.tenant.grantScopeProjectPrefix(tenant, scope.workspace, scope.project)
  return (await tx.scan(prefix)).map((entry) => {
    /** `<kind>/<principal>`. */
    const [kind, principal] = entry.key.slice(prefix.length).split('/').map(decodeURIComponent)
    return { kind: kind as IGrantHolder, principal: principal as string }
  })
}

/** Access values implied by one grant record on a workspace (inheritance to its projects). */
export function workspaceImplied(access: readonly GrantAccess[]): Set<GrantAccess> {
  /** Implied values. */
  const values = new Set<GrantAccess>()
  if (access.includes(GrantAccess.admin))
    for (const value of Object.values(GrantAccess)) values.add(value)
  if (access.includes(GrantAccess.write)) values.add(GrantAccess.read).add(GrantAccess.write)
  if (access.includes(GrantAccess.read)) values.add(GrantAccess.read)
  return values
}

/** Access values implied by one grant record on a project. */
export function projectImplied(access: readonly GrantAccess[]): Set<GrantAccess> {
  /** Implied values. */
  const values = new Set<GrantAccess>()
  if (access.includes(GrantAccess.write)) values.add(GrantAccess.read).add(GrantAccess.write)
  if (access.includes(GrantAccess.read)) values.add(GrantAccess.read)
  if (access.includes(GrantAccess.publish)) values.add(GrantAccess.read).add(GrantAccess.publish)
  return values
}
