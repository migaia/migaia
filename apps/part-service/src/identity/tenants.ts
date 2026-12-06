import { PrincipalKind, TenantRole } from '@migaia/part-contract/commands'
import type { ICatalogKv } from '../store.ts'
import { IdentityText, StoreKey } from '../text.ts'
import type { IGrantHolder } from './grants.ts'
import { readAgent, readOrg, readUser, writeOrg } from './principals.ts'
import type { IMembership, IOrgRecord, IUserRecord } from './types.ts'

/** A resolved tenant: a team tenant (`org` record) or a user's shadow tenant. */
export type ITenantInfo =
  | {
      readonly id: string
      readonly personal: false
      readonly name: string
      readonly org: IOrgRecord
    }
  | {
      readonly id: string
      readonly personal: true
      readonly name: string
      readonly user: IUserRecord
    }

/** Rank of a tenant role; higher ranks include lower ones. */
export const ROLE_RANK: Readonly<Record<TenantRole, number>> = { member: 1, admin: 2, owner: 3 }

/**
 * Resolves a tenant id with at most two key reads: an `org` record makes it a team tenant, a lone
 * `user` record makes it that user's shadow tenant (sole member, owner), else it does not exist.
 */
export async function resolveTenant(
  tx: ICatalogKv,
  tenant: string
): Promise<ITenantInfo | undefined> {
  /** Team record. */
  const org = await readOrg(tx, tenant)
  if (org !== undefined) return { id: tenant, personal: false, name: org.name, org }
  /** User record. */
  const user = await readUser(tx, tenant)
  if (user === undefined) return undefined
  return {
    id: tenant,
    personal: true,
    name: IdentityText.personalTenantName(user.displayName),
    user
  }
}

/** Role of a principal in a tenant: owner of its own shadow tenant, else the membership role. */
export async function tenantRoleOf(
  tx: ICatalogKv,
  tenant: string,
  principal: string
): Promise<TenantRole | undefined> {
  /** Tenant. */
  const info = await resolveTenant(tx, tenant)
  if (info === undefined) return undefined
  if (info.personal) return principal === tenant ? TenantRole.owner : undefined
  return (await tx.json<IMembership>(StoreKey.tenant.member(tenant, principal)))?.role
}

/** Writes a membership with its reverse key and owner index (all three together). */
export async function writeMembership(
  tx: ICatalogKv,
  tenant: string,
  principal: string,
  role: TenantRole,
  at: string,
  invitedBy?: string
): Promise<void> {
  /** Earlier membership. */
  const earlier = await tx.json<IMembership>(StoreKey.tenant.member(tenant, principal))
  /** Stored membership. */
  const membership: IMembership = {
    role,
    joinedAt: earlier?.joinedAt ?? at,
    ...((earlier?.invitedBy ?? invitedBy) === undefined
      ? {}
      : { invitedBy: earlier?.invitedBy ?? invitedBy }),
    version: (earlier?.version ?? 0) + 1
  }
  await tx.put(StoreKey.tenant.member(tenant, principal), membership)
  await tx.put(StoreKey.identity.membership(principal, tenant), { role })
  if (role === TenantRole.owner) await tx.put(StoreKey.tenant.owner(tenant, principal), true)
  else await tx.remove(StoreKey.tenant.owner(tenant, principal))
}

/** Deletes a membership, its reverse key and owner index. */
export async function deleteMembership(
  tx: ICatalogKv,
  tenant: string,
  principal: string
): Promise<void> {
  await tx.remove(StoreKey.tenant.member(tenant, principal))
  await tx.remove(StoreKey.identity.membership(principal, tenant))
  await tx.remove(StoreKey.tenant.owner(tenant, principal))
}

/** True when the tenant keeps an owner other than `principal` (reads at most two owner keys). */
export async function hasOtherOwner(
  tx: ICatalogKv,
  tenant: string,
  principal: string
): Promise<boolean> {
  /** First two owners. */
  const owners = await tx.scan(StoreKey.tenant.ownerPrefix(tenant), { limit: 2 })
  return owners.some((entry) => entry.key !== StoreKey.tenant.owner(tenant, principal))
}

/**
 * Promotes a shadow tenant in the caller's transaction: writes the `org` record under the same id
 * and the user's owner membership. No other tenant key moves.
 */
export async function promoteTenant(
  tx: ICatalogKv,
  user: IUserRecord,
  name: string,
  at: string
): Promise<IOrgRecord> {
  /** Team record. */
  const org: IOrgRecord = {
    id: user.id,
    kind: 'org',
    name,
    createdBy: user.id,
    createdAt: at,
    version: 1
  }
  await writeOrg(tx, org)
  await writeMembership(tx, user.id, user.id, TenantRole.owner, at)
  return org
}

/** Tenants a user belongs to: its shadow tenant (until promoted) then memberships, in key order. */
export async function membershipsOf(
  tx: ICatalogKv,
  user: string
): Promise<{ readonly tenant: string; readonly role: TenantRole }[]> {
  /** Collected tenants. */
  const tenants: { tenant: string; role: TenantRole }[] = []
  if ((await readOrg(tx, user)) === undefined)
    tenants.push({ tenant: user, role: TenantRole.owner })
  /** Reverse prefix. */
  const prefix = StoreKey.identity.membershipPrefix(user)
  for (const entry of await tx.scan<{ role: TenantRole }>(prefix))
    tenants.push({
      tenant: decodeURIComponent(entry.key.slice(prefix.length)),
      role: entry.value.role
    })
  return tenants
}

/**
 * Kind of a principal inside a tenant: `user` when it is a member (or the shadow tenant's user),
 * `agent` when it is an agent of the tenant, else undefined. Ids are unique across kinds.
 */
export async function holderKindIn(
  tx: ICatalogKv,
  tenant: string,
  principal: string
): Promise<IGrantHolder | undefined> {
  if ((await tenantRoleOf(tx, tenant, principal)) !== undefined) return PrincipalKind.user
  /** Agent record. */
  const agent = await readAgent(tx, principal)
  return agent !== undefined && agent.tenant === tenant ? PrincipalKind.agent : undefined
}
