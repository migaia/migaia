import type { ICatalogKv } from '../store.ts'
import { IdentityHeader, StoreKey } from '../text.ts'
import { IdentityTime } from './config.ts'
import { randomSecret, sha256Hex } from './crypto.ts'
import type { IPersonalTokenRecord } from './types.ts'

/** Issues a personal access token (`pat_` prefix); returns the secret once. */
export async function issuePersonalToken(
  tx: ICatalogKv,
  record: IPersonalTokenRecord
): Promise<string> {
  /** Secret. */
  const token = `${IdentityHeader.patPrefix}${randomSecret()}`
  /** Hash. */
  const hash = sha256Hex(token)
  await tx.put(StoreKey.identity.pat(hash), record)
  await tx.put(StoreKey.tenant.patId(record.tenant, record.id), hash)
  await tx.put(StoreKey.identity.patByUser(record.user, record.tenant, record.id), hash)
  return token
}

/** Deletes one personal token by hash (all three keys). */
async function removeByHash(
  tx: ICatalogKv,
  hash: string,
  record: IPersonalTokenRecord
): Promise<void> {
  await tx.remove(StoreKey.identity.pat(hash))
  await tx.remove(StoreKey.tenant.patId(record.tenant, record.id))
  await tx.remove(StoreKey.identity.patByUser(record.user, record.tenant, record.id))
}

/**
 * Personal token of a secret: expired records are deleted on read; `lastUsedAt` is written at most
 * once an hour per token.
 */
export async function readPersonalToken(
  tx: ICatalogKv,
  token: string,
  now: number
): Promise<{ readonly hash: string; readonly record: IPersonalTokenRecord } | undefined> {
  /** Hash. */
  const hash = sha256Hex(token)
  /** Record. */
  const record = await tx.json<IPersonalTokenRecord>(StoreKey.identity.pat(hash))
  if (record === undefined) return undefined
  if (Date.parse(record.expiresAt) <= now) {
    await removeByHash(tx, hash, record)
    return undefined
  }
  if (
    record.lastUsedAt === undefined ||
    now - Date.parse(record.lastUsedAt) >= IdentityTime.patLastUsedMs
  ) {
    /** Touched record. */
    const touched = { ...record, lastUsedAt: new Date(now).toISOString() }
    await tx.put(StoreKey.identity.pat(hash), touched)
    return { hash, record: touched }
  }
  return { hash, record }
}

/** Personal token of a tenant by id. */
export async function personalTokenById(
  tx: ICatalogKv,
  tenant: string,
  id: string
): Promise<{ readonly hash: string; readonly record: IPersonalTokenRecord } | undefined> {
  /** Hash. */
  const hash = await tx.json<string>(StoreKey.tenant.patId(tenant, id))
  if (hash === undefined) return undefined
  /** Record. */
  const record = await tx.json<IPersonalTokenRecord>(StoreKey.identity.pat(hash))
  return record === undefined ? undefined : { hash, record }
}

/** Deletes one token by id; false when it did not exist. */
export async function revokePersonalToken(
  tx: ICatalogKv,
  tenant: string,
  id: string
): Promise<boolean> {
  /** Token. */
  const found = await personalTokenById(tx, tenant, id)
  if (found === undefined) return false
  await removeByHash(tx, found.hash, found.record)
  return true
}

/** Personal tokens of a user (in one tenant, or all); linear in them. */
export async function personalTokensOf(
  tx: ICatalogKv,
  user: string,
  tenant?: string
): Promise<{ readonly hash: string; readonly record: IPersonalTokenRecord }[]> {
  /** Found tokens. */
  const tokens: { hash: string; record: IPersonalTokenRecord }[] = []
  for (const entry of await tx.scan<string>(StoreKey.identity.patByUserPrefix(user, tenant))) {
    /** Record. */
    const record = await tx.json<IPersonalTokenRecord>(StoreKey.identity.pat(entry.value))
    if (record !== undefined) tokens.push({ hash: entry.value, record })
  }
  return tokens
}

/** Deletes a tenant's personal tokens limited to `workspace`; linear in the tenant's tokens. */
export async function removePersonalTokensIn(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  for (const entry of await tx.scan<string>(StoreKey.tenant.patIdPrefix(tenant))) {
    /** Record. */
    const record = await tx.json<IPersonalTokenRecord>(StoreKey.identity.pat(entry.value))
    if (record?.scope?.workspace === workspace) await removeByHash(tx, entry.value, record)
  }
}

/** Deletes a user's personal tokens (one tenant, or all). */
export async function removePersonalTokensOf(
  tx: ICatalogKv,
  user: string,
  tenant?: string
): Promise<void> {
  for (const token of await personalTokensOf(tx, user, tenant))
    await removeByHash(tx, token.hash, token.record)
}

/** Number of a tenant's personal tokens limited to `workspace`; linear in the tenant's tokens. */
export async function countPersonalTokensIn(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<number> {
  /** Count. */
  let count = 0
  for (const entry of await kv.scan<string>(StoreKey.tenant.patIdPrefix(tenant)))
    if (
      (await kv.json<IPersonalTokenRecord>(StoreKey.identity.pat(entry.value)))?.scope
        ?.workspace === workspace
    )
      count += 1
  return count
}
