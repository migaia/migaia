import { SessionApp } from '@migaia/part-contract/commands'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { IdentityTime } from './config.ts'
import { randomSecret, sha256Hex } from './crypto.ts'
import type { ISessionRecord } from './types.ts'

/** Fields of a new session the issuer supplies. */
export type ISessionInput = Omit<ISessionRecord, 'createdAt' | 'expiresAt' | 'slidAt'>

/** A freshly issued session: the id (shown once, in a response header), its hash and lifetime. */
export type IIssuedSession = {
  readonly id: string
  readonly hash: string
  readonly maxAgeSeconds: number
}

/** Lifetime of a session of one app. */
export function sessionLifetimeMs(app: SessionApp): number {
  return app === SessionApp.editor ? IdentityTime.editorSessionMs : IdentityTime.consoleSessionMs
}

/** Slide interval of a session of one app. */
function slideIntervalMs(app: SessionApp): number {
  return app === SessionApp.editor ? IdentityTime.editorSlideMs : IdentityTime.consoleSlideMs
}

/**
 * Sessions: issue, resolve (with sliding expiry), list and revoke. Only the SHA-256 of a session id
 * is stored; reverse indexes by user, parent, bound project and bound tenant are written and
 * deleted with the session, so every revocation by prefix is linear in the revoked sessions.
 */
export class SessionStore {
  /** Service clock. */
  readonly #clock: () => number

  /** Binds the store to the service clock. */
  constructor(clock: () => number) {
    this.#clock = clock
  }

  /** Issues one session in the caller's transaction. */
  async issue(tx: ICatalogKv, input: ISessionInput): Promise<IIssuedSession> {
    /** Session id (secret). */
    const id = randomSecret()
    /** Stored key hash. */
    const hash = sha256Hex(id)
    /** Now. */
    const now = this.#clock()
    /** Lifetime. */
    const lifetime = sessionLifetimeMs(input.app)
    /** Stored record. */
    const record: ISessionRecord = {
      ...input,
      createdAt: new Date(now).toISOString(),
      expiresAt: new Date(now + lifetime).toISOString(),
      slidAt: new Date(now).toISOString()
    }
    await tx.put(StoreKey.identity.session(hash), record)
    await this.#writeIndexes(tx, hash, record)
    return { id, hash, maxAgeSeconds: lifetime / 1000 }
  }

  /** Writes the reverse indexes of a session. */
  async #writeIndexes(tx: ICatalogKv, hash: string, record: ISessionRecord): Promise<void> {
    await tx.put(StoreKey.identity.sessionByUser(record.user, hash), true)
    if (record.parent !== undefined)
      await tx.put(StoreKey.identity.sessionChild(record.parent, hash), true)
    if (record.bound !== undefined) {
      await tx.put(
        StoreKey.identity.sessionProject(
          record.bound.tenant,
          record.bound.workspace,
          record.bound.project,
          hash
        ),
        true
      )
      await tx.put(StoreKey.identity.sessionTenant(record.bound.tenant, record.user, hash), true)
    }
  }

  /** Session record by hash, deleting it (and returning undefined) when it expired. */
  async read(tx: ICatalogKv, hash: string): Promise<ISessionRecord | undefined> {
    /** Stored record. */
    const record = await tx.json<ISessionRecord>(StoreKey.identity.session(hash))
    if (record === undefined) return undefined
    if (Date.parse(record.expiresAt) <= this.#clock()) {
      await this.delete(tx, hash)
      return undefined
    }
    return record
  }

  /**
   * Resolves a session id: undefined when unknown or expired; an editor session also needs its
   * parent console session (else it is deleted). With `slide`, extends the expiry at most once per
   * slide interval and reports the new max age.
   */
  async resolve(
    tx: ICatalogKv,
    id: string,
    slide: boolean
  ): Promise<
    | { readonly hash: string; readonly record: ISessionRecord; readonly slidMaxAge?: number }
    | undefined
  > {
    /** Hash. */
    const hash = sha256Hex(id)
    /** Record. */
    const record = await this.read(tx, hash)
    if (record === undefined) return undefined
    if (record.parent !== undefined && (await this.read(tx, record.parent)) === undefined) {
      await this.delete(tx, hash)
      return undefined
    }
    /** Now. */
    const now = this.#clock()
    if (!slide || now - Date.parse(record.slidAt) <= slideIntervalMs(record.app))
      return { hash, record }
    /** Lifetime. */
    const lifetime = sessionLifetimeMs(record.app)
    /** Slid record. */
    const slid: ISessionRecord = {
      ...record,
      expiresAt: new Date(now + lifetime).toISOString(),
      slidAt: new Date(now).toISOString()
    }
    await tx.put(StoreKey.identity.session(hash), slid)
    return { hash, record: slid, slidMaxAge: lifetime / 1000 }
  }

  /** Deletes a session, its indexes and, for a console session, its child editor sessions. */
  async delete(tx: ICatalogKv, hash: string): Promise<boolean> {
    /** Record. */
    const record = await tx.json<ISessionRecord>(StoreKey.identity.session(hash))
    if (record === undefined) return false
    await tx.remove(StoreKey.identity.session(hash))
    await tx.remove(StoreKey.identity.sessionByUser(record.user, hash))
    if (record.parent !== undefined)
      await tx.remove(StoreKey.identity.sessionChild(record.parent, hash))
    if (record.bound !== undefined) {
      await tx.remove(
        StoreKey.identity.sessionProject(
          record.bound.tenant,
          record.bound.workspace,
          record.bound.project,
          hash
        )
      )
      await tx.remove(StoreKey.identity.sessionTenant(record.bound.tenant, record.user, hash))
    }
    for (const child of await this.#hashesBelow(tx, StoreKey.identity.sessionChildPrefix(hash)))
      await this.delete(tx, child)
    return true
  }

  /** Hashes stored below an index prefix. */
  async #hashesBelow(tx: ICatalogKv, prefix: string): Promise<string[]> {
    return (await tx.scan(prefix)).map((entry) => entry.key.slice(prefix.length))
  }

  /** Every session hash of a user. */
  hashesOfUser(tx: ICatalogKv, user: string): Promise<string[]> {
    return this.#hashesBelow(tx, StoreKey.identity.sessionByUserPrefix(user))
  }

  /**
   * Deletes every session of a user except `keep` and its children; returns how many were deleted.
   * Linear in the user's sessions.
   */
  async revokeUser(tx: ICatalogKv, user: string, keep?: string): Promise<number> {
    /** Deleted count. */
    let removed = 0
    for (const hash of await this.hashesOfUser(tx, user)) {
      if (hash === keep) continue
      /** Record. */
      const record = await tx.json<ISessionRecord>(StoreKey.identity.session(hash))
      if (keep !== undefined && record?.parent === keep) continue
      if (await this.delete(tx, hash)) removed += 1
    }
    return removed
  }

  /** Deletes every editor session bound to a project (project delete side); linear in them. */
  async revokeProject(
    tx: ICatalogKv,
    tenant: string,
    workspace: string,
    project: string
  ): Promise<number> {
    /** Bound sessions. */
    const hashes = await this.#hashesBelow(
      tx,
      StoreKey.identity.sessionProjectPrefix(tenant, workspace, project)
    )
    for (const hash of hashes) await this.delete(tx, hash)
    return hashes.length
  }

  /** Deletes a user's editor sessions bound to one tenant (member removal side). */
  async revokeTenant(tx: ICatalogKv, tenant: string, user: string): Promise<number> {
    /** Bound sessions. */
    const hashes = await this.#hashesBelow(tx, StoreKey.identity.sessionTenantPrefix(tenant, user))
    for (const hash of hashes) await this.delete(tx, hash)
    return hashes.length
  }
}
