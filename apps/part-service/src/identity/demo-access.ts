/**
 * Dev-mode read-only Demo tenant access helpers.
 *
 * Ensures EVERY user account on a `--dev` catalog server — both newly signed-up accounts and
 * pre-existing accounts created before `Demo` was seeded — has `TenantRole.member` on `Demo` plus
 * `GrantAccess.read` on every Demo workspace.
 */
import { GrantAccess, TenantRole } from '@migaia/part-contract/commands'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { addGrant, readGrant } from './grants.ts'
import { tenantRoleOf, writeMembership } from './tenants.ts'
import type { IMembership, IUserRecord } from './types.ts'

/** Stored metadata for the dev-mode `Demo` tenant (`StoreKey.identity.demoTenant`). */
export type IDemoTenantRecord = {
  readonly tenantId: string
  readonly workspaces: readonly string[]
}

/**
 * Checks whether `principalId` is a non-admin/non-owner caller inspecting the shared read-only
 * `Demo` tenant. When restricted, returns the set of seeded Demo owner principal IDs so callers
 * NEVER see other registered users' names, emails, or audit actions on `Demo`.
 */
export async function checkDemoPrivacyScope(
  kv: ICatalogKv,
  tenantId: string,
  principalId: string
): Promise<{
  readonly isDemoRestricted: boolean
  readonly ownerIds: ReadonlySet<string>
}> {
  /** Registered dev-mode Demo tenant metadata. */
  const demo = await kv.json<IDemoTenantRecord>(StoreKey.identity.demoTenant)
  if (demo === undefined || demo.tenantId !== tenantId) {
    return { isDemoRestricted: false, ownerIds: new Set() }
  }
  /** Caller's tenant role on Demo. */
  const callerRole = await tenantRoleOf(kv, tenantId, principalId)
  if (callerRole === TenantRole.owner || callerRole === TenantRole.admin) {
    return { isDemoRestricted: false, ownerIds: new Set() }
  }
  /** Seeded Demo owner principal IDs (never other regular members). */
  const ownerIds = new Set<string>()
  const prefix = StoreKey.tenant.memberPrefix(tenantId)
  for (const entry of await kv.scan<IMembership>(prefix)) {
    if (entry.value.role === TenantRole.owner) {
      ownerIds.add(decodeURIComponent(entry.key.slice(prefix.length)))
    }
  }
  return { isDemoRestricted: true, ownerIds }
}

/**
 * Grants `userId` read-only access to the dev-mode `Demo` tenant and all its workspaces when not
 * already granted. Idempotent and performs zero writes when membership and grants already exist.
 */
export async function ensureDemoReadAccess(
  tx: ICatalogKv,
  userId: string,
  now: string
): Promise<void> {
  /** Registered dev-mode Demo tenant metadata. */
  const demo = await tx.json<IDemoTenantRecord>(StoreKey.identity.demoTenant)
  if (demo === undefined || demo.tenantId === userId) return
  /** Existing role of `userId` in `Demo`, if any. */
  const role = await tenantRoleOf(tx, demo.tenantId, userId)
  if (role === undefined) {
    await writeMembership(tx, demo.tenantId, userId, TenantRole.member, now)
  }
  if (role === TenantRole.owner || role === TenantRole.admin) return
  for (const ws of demo.workspaces) {
    /** Existing workspace grant for `userId`. */
    const existing = await readGrant(tx, demo.tenantId, 'user', userId, { workspace: ws })
    if (existing !== undefined && existing.access.includes(GrantAccess.read)) continue
    await addGrant(
      tx,
      demo.tenantId,
      'user',
      userId,
      { workspace: ws },
      [GrantAccess.read],
      demo.tenantId,
      now
    )
  }
}

/**
 * Backfills read-only access to `demoTenantId` and `workspaceId` for every pre-existing user
 * account (except `ownerId`) so accounts created before Demo seeding immediately see Demo.
 */
export async function backfillDemoReadAccess(
  tx: ICatalogKv,
  demoTenantId: string,
  workspaceId: string,
  ownerId: string,
  now: string
): Promise<void> {
  /** All existing user principal records in the catalog. */
  const users = await tx.scan<IUserRecord>(StoreKey.identity.principalPrefix('user'))
  for (const entry of users) {
    /** User id. */
    const uid = entry.value.id
    if (uid === ownerId) continue
    /** Existing role of `uid` in `Demo`, if any. */
    const role = await tenantRoleOf(tx, demoTenantId, uid)
    if (role === undefined) {
      await writeMembership(tx, demoTenantId, uid, TenantRole.member, now)
    }
    if (role === TenantRole.owner || role === TenantRole.admin) continue
    /** Existing grant for `uid` on `workspaceId`. */
    const existing = await readGrant(tx, demoTenantId, 'user', uid, { workspace: workspaceId })
    if (existing !== undefined && existing.access.includes(GrantAccess.read)) continue
    await addGrant(
      tx,
      demoTenantId,
      'user',
      uid,
      { workspace: workspaceId },
      [GrantAccess.read],
      demoTenantId,
      now
    )
  }
}
