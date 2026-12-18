/**
 * Short-lived, single-use CLI link authorization code service (`@migaia/part-service`).
 *
 * Mints 5-minute random link codes stored as SHA-256 hashes in `ICatalogKv` and redeems them
 * atomically once, rejecting expired codes with `410 LINK_CODE_EXPIRED` and replays with `409
 * LINK_CODE_CONSUMED`.
 */
import { createHash, randomBytes } from 'node:crypto'
import { CatalogFailure, Code } from './failure.ts'
import type { IProjectRef } from './project-core.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'
import { LIMITS, Time } from './service-rules.ts'

/** Default lifetime of a minted CLI link code. */
const LINK_CODE_TTL_MS = LIMITS.link.codeLasts * Time.minute

/** Stored record for one minted CLI link code under `id/link-code/<sha256>`. */
export type ILinkCodeRecord = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly actor: string
  readonly expiresAt: string
  readonly consumed: boolean
}

/** Result returned by `LinkCodeService.mint`. */
export type IMintedLinkCode = {
  readonly code: string
  readonly expiresAt: string
  readonly command: string
}

/** Result returned by `LinkCodeService.redeem`. */
export type IRedeemedLinkCode = {
  readonly org: string
  readonly workspace: string
  readonly project: string
  readonly expiresAt: string
}

/** Computes lowercase hex SHA-256 of a link code string. */
function hashLinkCode(code: string): string {
  return createHash('sha256').update(code, 'utf8').digest('hex')
}

/** Manages minting and atomic single-use redemption of short-lived CLI link codes. */
export class LinkCodeService {
  /** Mints a random 5-minute single-use code bound to `ref` and persists its hash. */
  async mint(
    kv: ICatalogKv,
    ref: IProjectRef,
    actor: string,
    nowMs: number,
    ttlMs: number = LINK_CODE_TTL_MS
  ): Promise<IMintedLinkCode> {
    /** Random opaque one-time code. */
    const code = `ptm_lnk_${randomBytes(18).toString('base64url')}`
    /** ISO expiry timestamp. */
    const expiresAt = new Date(nowMs + ttlMs).toISOString()
    /** Persisted record stored by SHA-256 hash. */
    const record: ILinkCodeRecord = {
      tenant: ref.tenant,
      workspace: ref.workspace,
      project: ref.project,
      actor,
      expiresAt,
      consumed: false
    }
    await kv.put(StoreKey.identity.linkCode(hashLinkCode(code)), record)
    /** Copyable CLI link command carrying the one-time code. */
    const command = `partom link --org ${ref.tenant} --workspace ${ref.workspace} --project ${ref.project} --code ${code}`
    return { code, expiresAt, command }
  }

  /**
   * Redeems a one-time link code inside a transaction, marking it consumed on first use and
   * throwing `LINK_CODE_EXPIRED` or `LINK_CODE_CONSUMED` otherwise.
   */
  async redeem(kv: ICatalogKv, rawCode: string, nowMs: number): Promise<IRedeemedLinkCode> {
    /** Trimmed code string. */
    const code = rawCode.trim()
    if (code.length === 0) throw new CatalogFailure(Code.linkCodeExpired)
    /** Storage key for the code hash. */
    const key = StoreKey.identity.linkCode(hashLinkCode(code))
    /** Stored link code record. */
    const record = await kv.json<ILinkCodeRecord>(key)
    if (record === undefined) throw new CatalogFailure(Code.linkCodeExpired)
    if (record.consumed) throw new CatalogFailure(Code.linkCodeConsumed)
    if (Date.parse(record.expiresAt) <= nowMs) throw new CatalogFailure(Code.linkCodeExpired)
    await kv.put(key, { ...record, consumed: true })
    return {
      org: record.tenant,
      workspace: record.workspace,
      project: record.project,
      expiresAt: record.expiresAt
    }
  }
}
