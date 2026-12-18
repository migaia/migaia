import { LIMITS } from './service-rules.ts'
/** Hex SHA-256 of a token, the only form stored. */
export function tokenHash(token: string): string {
  return new Bun.CryptoHasher('sha256').update(token).digest('hex')
}

/** New random token: 32 bytes as base64url. */
export function newToken(): string {
  return Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString('base64url')
}

/** Most credentials the write limiter tracks at once; the oldest entry is evicted when full. */
const LIMITER_MAX_KEYS = LIMITS.rate.tracked

/**
 * Sliding one-minute write counter per credential hash. Bounded: each admission drops timestamps
 * older than a minute and deletes an emptied entry, `sweep` removes idle entries, and at most
 * `LIMITER_MAX_KEYS` credentials are tracked (insertion-order eviction, O(1)). An evicted
 * credential only restarts its count.
 */
export class WriteLimiter {
  /** Admitted request times per credential, oldest first. */
  readonly #times = new Map<string, number[]>()

  /** Number of tracked credentials. */
  get size(): number {
    return this.#times.size
  }

  /**
   * Admits a write unless the credential already made `limit` writes in the last minute. Only
   * admitted writes are recorded, so a client retrying after a refusal is admitted again once a
   * minute has passed since its earlier writes.
   */
  admit(credential: string, limit: number, now: number): boolean {
    /** Recent admitted times of the credential. */
    const times = (this.#times.get(credential) ?? []).filter((time) => now - time < 60000)
    if (times.length >= limit) {
      this.#times.set(credential, times)
      return false
    }
    times.push(now)
    if (!this.#times.has(credential) && this.#times.size >= LIMITER_MAX_KEYS) this.#evictOldest()
    this.#times.set(credential, times)
    return true
  }

  /** Deletes every entry whose newest admission is older than a minute; linear in the table. */
  sweep(now: number): void {
    for (const [credential, times] of this.#times)
      if (times.length === 0 || now - (times[times.length - 1] as number) >= 60000)
        this.#times.delete(credential)
  }

  /** Drops the entry inserted first. */
  #evictOldest(): void {
    /** First key in insertion order. */
    const first = this.#times.keys().next()
    if (first.done !== true) this.#times.delete(first.value)
  }
}
