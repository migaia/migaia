import type { IAuditScope } from '../failure.ts'
import { CatalogFailure, Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'
import { IdentityHeader, StoreKey } from '../text.ts'
import { IdentityTime } from './config.ts'
import { registerExpiry, unregisterExpiry } from './expiry.ts'
import { ROLE_RANK, membershipsOf, resolveTenant, type ITenantInfo } from './tenants.ts'
import type { IUserRecord } from './types.ts'

/** Stored login failure counter of one email key. */
export type ILoginFailure = {
  readonly count: number
  readonly windowStart: string
  readonly lockedUntil?: string
}

/** Public view of a user (`IUser`). */
export function userView(user: IUserRecord): {
  readonly id: string
  readonly email: string
  readonly displayName: string
  readonly avatar?: string
  readonly defaultTenant?: string
  readonly version: number
} {
  return {
    id: user.id,
    email: user.email,
    displayName: user.displayName,
    ...(user.avatar === undefined ? {} : { avatar: user.avatar }),
    ...(user.defaultTenant === undefined ? {} : { defaultTenant: user.defaultTenant }),
    version: user.version
  }
}

/** Tenant summary row of a role (`ITenantSummary`). */
export function tenantSummary(
  tenant: ITenantInfo,
  role: 'owner' | 'admin' | 'member'
): {
  readonly id: string
  readonly name: string
  readonly role: 'owner' | 'admin' | 'member'
  readonly personal: boolean
  readonly can: { readonly admin: boolean }
} {
  return {
    id: tenant.id,
    name: tenant.name,
    role,
    personal: tenant.personal,
    can: { admin: ROLE_RANK[role] >= ROLE_RANK.admin }
  }
}

/** Every tenant of a user as summaries, in membership key order (shadow tenant first). */
export async function tenantsOf(
  tx: ICatalogKv,
  user: string
): Promise<ReturnType<typeof tenantSummary>[]> {
  /** Summaries. */
  const rows: ReturnType<typeof tenantSummary>[] = []
  for (const membership of await membershipsOf(tx, user)) {
    /** Tenant. */
    const tenant = await resolveTenant(tx, membership.tenant)
    if (tenant !== undefined) rows.push(tenantSummary(tenant, membership.role))
  }
  return rows
}

/**
 * Default tenant the user chose, while still a member of it; `undefined` when none was chosen, so
 * `auth.me` omits the field and the client applies its own fallback (last used, then first
 * tenant).
 */
export function defaultTenantOf(
  user: IUserRecord,
  tenants: readonly { readonly id: string }[]
): string | undefined {
  if (
    user.defaultTenant !== undefined &&
    tenants.some((tenant) => tenant.id === user.defaultTenant)
  )
    return user.defaultTenant
  return undefined
}

/** Expiry time of a failure counter: the end of its window or its lock, whichever is later. */
function failureExpiry(failure: ILoginFailure): string {
  /** Window end. */
  const windowEnd = Date.parse(failure.windowStart) + IdentityTime.lockWindowMs
  /** Lock end. */
  const lockEnd = failure.lockedUntil === undefined ? 0 : Date.parse(failure.lockedUntil)
  return new Date(Math.max(windowEnd, lockEnd)).toISOString()
}

/**
 * Sign-in lockout per email key, counted whether or not the email exists, so neither the counter
 * nor the lock reveals registration. The `sign-in` rules say how many failures lock the key and for
 * how long from the fifth; while locked nothing is verified or counted.
 */
export class LoginGuard {
  /** Throws `LOGIN_LOCKED` with the remaining seconds while the key is locked. */
  async assertUnlocked(
    tx: ICatalogKv,
    emailKey: string,
    now: number,
    audit?: IAuditScope
  ): Promise<void> {
    /** Counter. */
    const failure = await tx.json<ILoginFailure>(StoreKey.identity.loginFail(emailKey))
    if (failure?.lockedUntil === undefined || Date.parse(failure.lockedUntil) <= now) return
    /** Remaining seconds, rounded up. */
    const seconds = Math.ceil((Date.parse(failure.lockedUntil) - now) / 1000)
    throw new CatalogFailure(Code.loginLocked, {
      extra: { retryAfterSeconds: seconds },
      headers: { [IdentityHeader.retryAfter]: String(seconds) },
      ...(audit === undefined ? {} : { audit })
    })
  }

  /** Records one failure in the caller's transaction (re-registering the expiry index). */
  async recordFailure(tx: ICatalogKv, emailKey: string, now: number): Promise<void> {
    /** Key. */
    const key = StoreKey.identity.loginFail(emailKey)
    /** Earlier counter. */
    const earlier = await tx.json<ILoginFailure>(key)
    /** Whether the earlier window is still open. */
    const open =
      earlier !== undefined &&
      now - Date.parse(earlier.windowStart) < IdentityTime.lockWindowMs &&
      (earlier.lockedUntil === undefined || Date.parse(earlier.lockedUntil) > now)
    /** New count. */
    const count = open ? earlier.count + 1 : 1
    /** New counter. */
    const next: ILoginFailure = {
      count,
      windowStart: open ? earlier.windowStart : new Date(now).toISOString(),
      ...(count >= IdentityTime.lockAfter
        ? { lockedUntil: new Date(now + IdentityTime.lockWindowMs).toISOString() }
        : {})
    }
    if (earlier !== undefined) await unregisterExpiry(tx, key, failureExpiry(earlier))
    await tx.put(key, next)
    await registerExpiry(tx, key, failureExpiry(next))
  }

  /** Clears the counter of a key and its expiry index entry. */
  async clear(tx: ICatalogKv, emailKey: string): Promise<void> {
    /** Key. */
    const key = StoreKey.identity.loginFail(emailKey)
    /** Earlier counter. */
    const earlier = await tx.json<ILoginFailure>(key)
    if (earlier === undefined) return
    await unregisterExpiry(tx, key, failureExpiry(earlier))
    await tx.remove(key)
  }
}
