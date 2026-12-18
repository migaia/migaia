import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { randomSecret, sha256Hex } from './crypto.ts'
import type { IAgentTokenRecord } from './types.ts'

/** Issues an agent token: global record by hash plus the tenant index; returns the secret once. */
export async function issueAgentToken(
  tx: ICatalogKv,
  record: IAgentTokenRecord
): Promise<{ readonly token: string; readonly hash: string }> {
  /** Secret. */
  const token = randomSecret()
  /** Hash. */
  const hash = sha256Hex(token)
  await tx.put(StoreKey.identity.agentToken(hash), record)
  await tx.put(StoreKey.tenant.agentTokenBy(record.tenant, record.agent, record.id), hash)
  return { token, hash }
}

/** Agent token record of a secret; expired records are deleted on read. */
export async function readAgentToken(
  tx: ICatalogKv,
  token: string,
  now: number
): Promise<{ readonly hash: string; readonly record: IAgentTokenRecord } | undefined> {
  /** Hash. */
  const hash = sha256Hex(token)
  /** Record. */
  const record = await tx.json<IAgentTokenRecord>(StoreKey.identity.agentToken(hash))
  if (record === undefined) return undefined
  if (Date.parse(record.expiresAt) <= now) {
    await tx.remove(StoreKey.identity.agentToken(hash))
    await tx.remove(StoreKey.tenant.agentTokenBy(record.tenant, record.agent, record.id))
    return undefined
  }
  return { hash, record }
}

/** Deletes every token of an agent (index and global keys); linear in its tokens. */
export async function removeAgentTokens(
  tx: ICatalogKv,
  tenant: string,
  agent: string
): Promise<void> {
  for (const entry of await tx.scan<string>(StoreKey.tenant.agentTokenByPrefix(tenant, agent))) {
    await tx.remove(StoreKey.identity.agentToken(entry.value))
    await tx.remove(entry.key)
  }
}

/** Deletes a tenant's agent tokens limited to `workspace`; linear in the tenant's agent tokens. */
export async function removeAgentTokensIn(
  tx: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<void> {
  for (const entry of await tx.scan<string>(StoreKey.tenant.agentTokenByAllPrefix(tenant))) {
    /** Record. */
    const record = await tx.json<IAgentTokenRecord>(StoreKey.identity.agentToken(entry.value))
    if (record?.scope?.workspace !== workspace) continue
    await tx.remove(StoreKey.identity.agentToken(entry.value))
    await tx.remove(entry.key)
  }
}

/** Number of a tenant's agent tokens limited to `workspace`; linear in the tenant's tokens. */
export async function countAgentTokensIn(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<number> {
  /** Count. */
  let count = 0
  for (const entry of await kv.scan<string>(StoreKey.tenant.agentTokenByAllPrefix(tenant)))
    if (
      (await kv.json<IAgentTokenRecord>(StoreKey.identity.agentToken(entry.value)))?.scope
        ?.workspace === workspace
    )
      count += 1
  return count
}
