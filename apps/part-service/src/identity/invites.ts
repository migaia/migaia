import {
  GrantAccess,
  InviteLinkStatus,
  InviteStatus,
  TenantRole
} from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { IdentityTime } from './config.ts'
import { randomSecret, sha256Hex } from './crypto.ts'
import { registerExpiry } from './expiry.ts'
import { addGrant } from './grants.ts'
import { freshPrincipalId } from './principals.ts'
import { ROLE_RANK, tenantRoleOf, writeMembership } from './tenants.ts'
import type { IInviteGrant, IInviteRecord, IProjectFacts, IScopeShape } from './types.ts'
import type { WorkspaceRecords } from './workspaces.ts'

/** Global lookup of an invite token: tenant and invite id. */
type IInviteLookup = { readonly tenant: string; readonly invite: string }

/**
 * Takes the access to `workspace` out of a tenant's pending invitations, so accepting one later
 * does not grant a new workspace that reuses the id; linear in the tenant's invitations.
 */
export async function dropInvitedAccess(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  for (const entry of await tx.scan<IInviteRecord>(StoreKey.tenant.invitePrefix(tenant))) {
    /** Invitation. */
    const invite = entry.value
    if (invite.status !== InviteStatus.pending) continue
    /** Grants on other workspaces. */
    const grants = invite.grants.filter((grant) => grant.scope.workspace !== workspace)
    if (grants.length < invite.grants.length)
      await tx.put(entry.key, { ...invite, grants, version: invite.version + 1 })
  }
}

/** Public summary of an invite (`IInviteSummary`). */
export function inviteSummary(
  record: IInviteRecord,
  now: number
): {
  readonly id: string
  readonly email: string
  readonly role: string
  readonly status: IInviteRecord['status']
  readonly expired: boolean
  readonly invitedBy: string
  readonly expiresInSeconds: number
} {
  /** Remaining milliseconds. */
  const remaining = Date.parse(record.expiresAt) - now
  return {
    id: record.id,
    email: record.email,
    role: record.role,
    status: record.status,
    expired: record.status === InviteStatus.pending && remaining <= 0,
    invitedBy: record.invitedBy,
    expiresInSeconds: Math.max(0, Math.ceil(remaining / 1000))
  }
}

/** True for a pending invite that has not expired. */
function usable(record: IInviteRecord, now: number): boolean {
  return record.status === InviteStatus.pending && Date.parse(record.expiresAt) > now
}

/**
 * Invites of team tenants: records, one-time link tokens (only their hash is stored, with a global
 * lookup kept for a while past expiry for link status), resend, revoke and accept. One pending
 * invite per tenant and email through the `invite-email` index.
 */
export class InviteBook {
  /** Workspace records for grant scope checks. */
  readonly #workspaces: WorkspaceRecords
  /** Project facts for grant scope checks. */
  readonly #facts: IProjectFacts

  /** Binds the book. */
  constructor(workspaces: WorkspaceRecords, facts: IProjectFacts) {
    this.#workspaces = workspaces
    this.#facts = facts
  }

  /** True when a grant scope exists. */
  async scopeExists(tx: ICatalogKv, tenant: string, scope: IScopeShape): Promise<boolean> {
    if ((await this.#workspaces.get(tx, tenant, scope.workspace)) === undefined) return false
    if (scope.project === undefined) return true
    /** Fact. */
    const fact = await this.#facts.get(tx, tenant, scope.workspace, scope.project)
    return fact !== undefined && fact.state !== 'deleted'
  }

  /**
   * True when an accepted invitation may write its grant on `scope`: the scope exists, or is a
   * deleted workspace, whose access works again if it is restored and goes with its purge.
   */
  async #accessible(tx: ICatalogKv, tenant: string, scope: IScopeShape): Promise<boolean> {
    if (await this.scopeExists(tx, tenant, scope)) return true
    return (
      scope.project === undefined &&
      (await this.#workspaces.deleted(tx, tenant, scope.workspace)) !== undefined
    )
  }

  /** Writes a fresh link token for a record; returns the secret and the updated record. */
  async #newToken(
    tx: ICatalogKv,
    record: Omit<IInviteRecord, 'tokenHash' | 'expiresAt'>,
    now: number,
    ttlMs: number
  ): Promise<{ readonly token: string; readonly record: IInviteRecord }> {
    /** Secret. */
    const token = randomSecret()
    /** Hash. */
    const tokenHash = sha256Hex(token)
    /** Expiry. */
    const expiresAt = new Date(now + ttlMs).toISOString()
    /** Stored record. */
    const stored: IInviteRecord = { ...record, tokenHash, expiresAt }
    await tx.put(StoreKey.tenant.invite(record.tenant, record.id), stored)
    /** Lookup key. */
    const lookup = StoreKey.identity.inviteToken(tokenHash)
    await tx.put(lookup, { tenant: record.tenant, invite: record.id } satisfies IInviteLookup)
    await registerExpiry(
      tx,
      lookup,
      new Date(now + ttlMs + IdentityTime.inviteKeepMs).toISOString()
    )
    return { token, record: stored }
  }

  /**
   * Creates one invite after the caller checked the entry; returns the link secret. An expired
   * pending invite of the same email is replaced (marked revoked).
   */
  async create(
    tx: ICatalogKv,
    tenant: string,
    entry: {
      readonly email: string
      readonly emailKey: string
      readonly role: 'admin' | 'member'
      readonly grants: readonly IInviteGrant[]
    },
    invitedBy: string,
    now: number,
    ttlMs: number
  ): Promise<{ readonly token: string; readonly record: IInviteRecord }> {
    /** Earlier pending invite of the email. */
    const earlierId = await tx.json<string>(StoreKey.tenant.inviteEmail(tenant, entry.emailKey))
    if (earlierId !== undefined) {
      /** Earlier record. */
      const earlier = await tx.json<IInviteRecord>(StoreKey.tenant.invite(tenant, earlierId))
      if (earlier !== undefined && earlier.status === InviteStatus.pending)
        await tx.put(StoreKey.tenant.invite(tenant, earlierId), {
          ...earlier,
          status: InviteStatus.revoked,
          updatedAt: new Date(now).toISOString(),
          version: earlier.version + 1
        })
    }
    /** Invite id. */
    const id = await freshPrincipalId(tx)
    /** Time. */
    const at = new Date(now).toISOString()
    /** Result. */
    const created = await this.#newToken(
      tx,
      {
        id,
        tenant,
        ...entry,
        invitedBy,
        status: InviteStatus.pending,
        createdAt: at,
        updatedAt: at,
        version: 1
      },
      now,
      ttlMs
    )
    await tx.put(StoreKey.tenant.inviteEmail(tenant, entry.emailKey), id)
    return created
  }

  /** The refusal code of one invite entry, or undefined when it may be created. */
  async entryRefusal(
    tx: ICatalogKv,
    tenant: string,
    emailKey: string,
    emailUser: string | undefined,
    now: number
  ): Promise<'INVITE_PENDING' | 'MEMBER_EXISTS' | undefined> {
    if (emailUser !== undefined && (await tenantRoleOf(tx, tenant, emailUser)) !== undefined)
      return Code.memberExists
    /** Pending id. */
    const pendingId = await tx.json<string>(StoreKey.tenant.inviteEmail(tenant, emailKey))
    if (pendingId === undefined) return undefined
    /** Pending record. */
    const pending = await tx.json<IInviteRecord>(StoreKey.tenant.invite(tenant, pendingId))
    return pending !== undefined && usable(pending, now) ? Code.invitePending : undefined
  }

  /** Invite record of a tenant by id, or `INVITE_INVALID`. */
  async byId(tx: ICatalogKv, tenant: string, id: string): Promise<IInviteRecord> {
    /** Record. */
    const record = await tx.json<IInviteRecord>(StoreKey.tenant.invite(tenant, id))
    if (record === undefined) throw new CatalogFailure(Code.inviteInvalid)
    return record
  }

  /** Lookup of a link token, or undefined. */
  lookup(tx: ICatalogKv, token: string): Promise<IInviteLookup | undefined> {
    return tx.json<IInviteLookup>(StoreKey.identity.inviteToken(sha256Hex(token)))
  }

  /** Status of a link for its holder: never an error. */
  async linkStatus(
    tx: ICatalogKv,
    token: string,
    now: number
  ): Promise<{ readonly status: InviteLinkStatus; readonly record?: IInviteRecord }> {
    /** Lookup. */
    const found = await this.lookup(tx, token)
    if (found === undefined) return { status: InviteLinkStatus.unknown }
    /** Record. */
    const record = await tx.json<IInviteRecord>(StoreKey.tenant.invite(found.tenant, found.invite))
    if (record === undefined) return { status: InviteLinkStatus.unknown }
    if (record.status === InviteStatus.accepted) return { status: InviteLinkStatus.used }
    if (record.status === InviteStatus.revoked || record.tokenHash !== sha256Hex(token))
      return { status: InviteLinkStatus.revoked }
    if (Date.parse(record.expiresAt) <= now) return { status: InviteLinkStatus.expired }
    return { status: InviteLinkStatus.pending, record }
  }

  /** The usable invite of a link, or `INVITE_INVALID` for every other state (one body for all). */
  async usableByToken(tx: ICatalogKv, token: string, now: number): Promise<IInviteRecord> {
    /** Status. */
    const status = await this.linkStatus(tx, token, now)
    if (status.record === undefined) throw new CatalogFailure(Code.inviteInvalid)
    return status.record
  }

  /** Resend: new token and expiry for a pending (even expired) invite; returns the secret. */
  async resend(
    tx: ICatalogKv,
    record: IInviteRecord,
    now: number,
    ttlMs: number
  ): Promise<{ readonly token: string; readonly record: IInviteRecord }> {
    if (record.status !== InviteStatus.pending) throw new CatalogFailure(Code.inviteInvalid)
    return this.#newToken(
      tx,
      { ...record, updatedAt: new Date(now).toISOString(), version: record.version + 1 },
      now,
      ttlMs
    )
  }

  /** Revoke: pending becomes revoked; revoked stays (idempotent); accepted is `INVITE_INVALID`. */
  async revoke(tx: ICatalogKv, record: IInviteRecord, now: number): Promise<IInviteRecord> {
    if (record.status === InviteStatus.revoked) return record
    if (record.status === InviteStatus.accepted) throw new CatalogFailure(Code.inviteInvalid)
    /** Revoked record. */
    const revoked: IInviteRecord = {
      ...record,
      status: InviteStatus.revoked,
      updatedAt: new Date(now).toISOString(),
      version: record.version + 1
    }
    await tx.put(StoreKey.tenant.invite(record.tenant, record.id), revoked)
    await tx.remove(StoreKey.tenant.inviteEmail(record.tenant, record.emailKey))
    return revoked
  }

  /**
   * Accepts an invite for a user in the caller's transaction: marks it accepted, writes the
   * membership (roles only rise) and the pre-granted scopes that still exist (others are skipped).
   */
  async accept(
    tx: ICatalogKv,
    record: IInviteRecord,
    user: string,
    now: number
  ): Promise<{
    readonly role: TenantRole
    readonly grants: {
      readonly principal: string
      readonly scope: IScopeShape
      readonly access: GrantAccess
    }[]
    readonly skipped: { readonly index: number; readonly reason: 'scope-missing' }[]
  }> {
    /** Time. */
    const at = new Date(now).toISOString()
    await tx.put(StoreKey.tenant.invite(record.tenant, record.id), {
      ...record,
      status: InviteStatus.accepted,
      updatedAt: at,
      version: record.version + 1
    })
    await tx.remove(StoreKey.tenant.inviteEmail(record.tenant, record.emailKey))
    /** Current role. */
    const current = await tenantRoleOf(tx, record.tenant, user)
    /** Resulting role. */
    const role =
      current !== undefined && ROLE_RANK[current] >= ROLE_RANK[record.role] ? current : record.role
    await writeMembership(tx, record.tenant, user, role, at, record.invitedBy)
    /** Applied grants. */
    const grants: { principal: string; scope: IScopeShape; access: GrantAccess }[] = []
    /** Skipped entries. */
    const skipped: { index: number; reason: 'scope-missing' }[] = []
    for (const [index, grant] of record.grants.entries()) {
      if (!(await this.#accessible(tx, record.tenant, grant.scope))) {
        skipped.push({ index, reason: 'scope-missing' })
        continue
      }
      await addGrant(
        tx,
        record.tenant,
        'user',
        user,
        grant.scope,
        [grant.access],
        record.invitedBy,
        at
      )
      grants.push({ principal: user, scope: grant.scope, access: grant.access })
    }
    return { role, grants, skipped }
  }
}
