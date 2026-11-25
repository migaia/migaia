/**
 * Core derive runtime (`framework/core/derive.ts`, State R7): Provides TTL-aware `DeriveCache`,
 * cached derive evaluation, and async derive snapshot types supporting `AbortController`
 * cancellation on superseded runs.
 */

/** One cached derive value with optional expiration epoch in milliseconds. */
type IDeriveCacheEntry<T> = {
  readonly value: T
  readonly expiresAt: number
}

/** Snapshot returned by an async derive hook (`useAsyncDerive`, State R7). */
export type IAsyncDeriveSnapshot<T> = {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: T
  readonly error?: Error
}

/** Context passed as the 2nd argument to async derive compute functions. */
export type IAsyncDeriveContext = {
  readonly signal: AbortSignal
  readonly params?: Readonly<Record<string, unknown>>
}

/** Bounded insertion-ordered TTL cache for sync and async derive results (O(1) get/set). */
export class DeriveCache<T = unknown> {
  /** Maximum retained entries before evicting the oldest entry. */
  readonly #maxEntries: number
  /** Cache key -> stored value and expiration timestamp. */
  readonly #entries = new Map<string, IDeriveCacheEntry<T>>()

  /** Creates a bounded derive cache (`maxEntries` defaults to 128). */
  constructor(maxEntries = 128) {
    this.#maxEntries = Math.max(1, maxEntries)
  }

  /** Reads a valid unexpired entry, deleting stale entries lazily in O(1). */
  get(key: string): { readonly hit: true; readonly value: T } | { readonly hit: false } {
    /** Stored cache entry for `key`, if any. */
    const entry = this.#entries.get(key)
    if (entry === undefined) return { hit: false }
    if (entry.expiresAt > 0 && Date.now() > entry.expiresAt) {
      this.#entries.delete(key)
      return { hit: false }
    }
    return { hit: true, value: entry.value }
  }

  /** Stores `value` under `key` with optional `ttl` in ms (0 or undefined = no expiry). */
  set(key: string, value: T, ttl?: number): void {
    if (this.#entries.size >= this.#maxEntries && !this.#entries.has(key)) {
      /** Oldest inserted cache key evicted to keep memory bounded. */
      const oldest = this.#entries.keys().next().value
      if (oldest !== undefined) this.#entries.delete(oldest)
    }
    /** Expiration epoch in ms (`0` disables time-based expiry). */
    const expiresAt = ttl !== undefined && ttl > 0 ? Date.now() + ttl : 0
    this.#entries.set(key, { value, expiresAt })
  }

  /** Clears all cached entries. */
  clear(): void {
    this.#entries.clear()
  }
}

/** Computes a deterministic cache key string from optional key template, deps, and params. */
export function buildDeriveCacheKey(
  keyPrefix: string | undefined,
  deps: unknown,
  params?: Readonly<Record<string, unknown>>
): string {
  /** Serialized dependency & parameter payload. */
  const serialized = JSON.stringify(params === undefined ? deps : [deps, params])
  return keyPrefix ? `${keyPrefix}:${serialized}` : serialized
}

/** Evaluates a synchronous derive function through a `DeriveCache` with optional `ttl` ms. */
export function evalCachedDerive<D, R>(
  cache: DeriveCache<R>,
  keyPrefix: string | undefined,
  ttl: number | undefined,
  deps: D,
  params: Readonly<Record<string, unknown>> | undefined,
  compute: (deps: D, params?: Readonly<Record<string, unknown>>) => R
): R {
  /** Cache key derived from `keyPrefix`, `deps`, and `params`. */
  const cacheKey = buildDeriveCacheKey(keyPrefix, deps, params)
  /** Cache lookup result. */
  const hit = cache.get(cacheKey)
  if (hit.hit) return hit.value
  /** Freshly computed derive result. */
  const value = compute(deps, params)
  cache.set(cacheKey, value, ttl)
  return value
}
