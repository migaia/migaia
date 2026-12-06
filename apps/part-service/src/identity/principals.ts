import { PrincipalKind } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { newPrincipalId } from './crypto.ts'
import type { IAgentRecord, IOrgRecord, IUserRecord } from './types.ts'

/** Attempts at a fresh principal id before giving up (collisions are practically unreachable). */
const ID_ATTEMPTS = 3

/** Reads a user principal. */
export function readUser(tx: ICatalogKv, id: string): Promise<IUserRecord | undefined> {
  return tx.json<IUserRecord>(StoreKey.identity.principal(PrincipalKind.user, id))
}

/** Reads a team tenant principal. */
export function readOrg(tx: ICatalogKv, id: string): Promise<IOrgRecord | undefined> {
  return tx.json<IOrgRecord>(StoreKey.identity.principal(PrincipalKind.org, id))
}

/** Reads an agent principal. */
export function readAgent(tx: ICatalogKv, id: string): Promise<IAgentRecord | undefined> {
  return tx.json<IAgentRecord>(StoreKey.identity.principal(PrincipalKind.agent, id))
}

/** Writes a user principal record. */
export function writeUser(tx: ICatalogKv, record: IUserRecord): Promise<void> {
  return tx.put(StoreKey.identity.principal(PrincipalKind.user, record.id), record)
}

/** Writes a team tenant principal record. */
export function writeOrg(tx: ICatalogKv, record: IOrgRecord): Promise<void> {
  return tx.put(StoreKey.identity.principal(PrincipalKind.org, record.id), record)
}

/** Writes an agent principal record. */
export function writeAgent(tx: ICatalogKv, record: IAgentRecord): Promise<void> {
  return tx.put(StoreKey.identity.principal(PrincipalKind.agent, record.id), record)
}

/** True when no principal of any kind uses `id`. */
async function idFree(tx: ICatalogKv, id: string): Promise<boolean> {
  for (const kind of Object.values(PrincipalKind))
    if ((await tx.json(StoreKey.identity.principal(kind, id))) !== undefined) return false
  return true
}

/**
 * A server-generated principal id that no user, org or agent uses, checked in the caller's
 * transaction; retries a colliding id up to three times.
 */
export async function freshPrincipalId(tx: ICatalogKv): Promise<string> {
  for (let attempt = 1; ; attempt += 1) {
    /** Candidate id. */
    const id = newPrincipalId()
    if (await idFree(tx, id)) return id
    if (attempt >= ID_ATTEMPTS) throw new CatalogFailure(Code.principalIdExhausted)
  }
}
