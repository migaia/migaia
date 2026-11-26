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
import type { IUserRecord } from './types.ts'

/** Stored metadata for the dev-mode `Demo` tenant (`StoreKey.identity.demoTenant`). */
export type IDemoTenantRecord = {
  readonly tenantId: string
  readonly workspaces: readonly string[]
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
