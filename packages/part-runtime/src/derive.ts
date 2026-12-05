/**
 * Core derive runtime (`framework/core/derive.ts`): Provides bounded O(1) TTL-aware `DeriveCache`,
 * cached sync derive evaluation, and framework-neutral `AsyncDeriveController` supporting
 * `AbortController` cancellation on superseded parameter changes.
 */

/** Default maximum entries retained per `DeriveCache` instance before FIFO eviction. */
export const DEFAULT_DERIVE_CACHE_MAX_ENTRIES = 256

/** One cached derive value with optional expiration epoch in milliseconds. */
type IDeriveCacheEntry<T> = {
  readonly value: T
  readonly expiresAt: number
}

/** Snapshot returned by async derives (`useAsyncDerive` and `AsyncDeriveController`). */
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

/** Options configuring cache behavior on `AsyncDeriveController`. */
export type IAsyncDeriveOptions<R> = {
  /** Optional explicit cache instance, or `false` to disable caching completely. */
  readonly cache?: DeriveCache<R> | false
  /** Optional key prefix prepended to serialized `(deps, params)`. */
  readonly keyPrefix?: string
  /** Optional TTL in milliseconds for cached async results. */
  readonly ttl?: number
}

/** Bounded insertion-ordered TTL cache for sync and async derive results (O(1) get/set). */
export class DeriveCache<T = unknown> {
  /** Maximum retained entries before evicting the oldest entry. */
  readonly #maxEntries: number
  /** Cache key -> stored value and expiration timestamp. */
  readonly #entries = new Map<string, IDeriveCacheEntry<T>>()

  /** Creates a bounded derive cache (`maxEntries` defaults to 256). */
  constructor(maxEntries = DEFAULT_DERIVE_CACHE_MAX_ENTRIES) {
    this.#maxEntries = Math.max(1, maxEntries)
  }

  /** Number of entries currently retained in the cache. */
  get size(): number {
    return this.#entries.size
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

/**
 * Evaluates a synchronous derive function through a `DeriveCache` with optional `ttl` ms. Passing
 * `cache === false` bypasses caching so `compute` runs on every call.
 */
export function evalCachedDerive<D, R>(
  cache: DeriveCache<R> | false,
  keyPrefix: string | undefined,
  ttl: number | undefined,
  deps: D,
  params: Readonly<Record<string, unknown>> | undefined,
  compute: (deps: D, params?: Readonly<Record<string, unknown>>) => R
): R {
  if (cache === false) return compute(deps, params)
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

/**
 * Last result of one synchronous derive, shared by every component that reads it. Readers of the
 * same store values pass the same inputs, so the derive runs once per input change instead of once
 * per reading component: a list template whose rows read a derive of the whole list would otherwise
 * recompute it for every row. Derives are pure functions of their inputs, so a shared result is the
 * result each reader would compute.
 */
export class SharedDeriveResult<R> {
  /** Inputs of the last computation, compared entry by entry; undefined before the first one. */
  #inputs: readonly unknown[] | undefined
  /** Result of the last computation, valid while `#inputs` is set. */
  #value: R | undefined

  /**
   * Returns the last result when every entry of `inputs` is `Object.is` the last inputs, else runs
   * `compute(deps)` and keeps its result with `inputs`. A throwing `compute` keeps no result.
   */
  read<D>(inputs: readonly unknown[], deps: D, compute: (deps: D) => R): R {
    if (this.#inputs !== undefined && sameInputs(this.#inputs, inputs)) return this.#value as R
    /** Fresh result for the new inputs. */
    const value = compute(deps)
    this.#inputs = inputs
    this.#value = value
    return value
  }
}

/** True when `a` and `b` have the same length and `Object.is`-equal entries. */
function sameInputs(a: readonly unknown[], b: readonly unknown[]): boolean {
  if (a.length !== b.length) return false
  // Bounded: one entry per store field the derive declares in `reads`, fixed when it is generated.
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false
  return true
}

/** Creates an unsubscribe handle bound to a listener set without nested closures. */
function detachDeriveListener(listeners: Set<() => void>, listener: () => void): () => void {
  return () => {
    listeners.delete(listener)
  }
}

/**
 * Framework-neutral controller for async derives: aborts any in-flight computation whenever `run`
 * is invoked with updated inputs or `dispose` is called, drops stale completions, and supports
 * optional `DeriveCache` (`ttl` or `false`).
 */
export class AsyncDeriveController<D, R> {
  /** Underlying async compute callback receiving `(deps, { signal, params })`. */
  readonly #compute: (deps: D, ctx: IAsyncDeriveContext) => Promise<R>
  /** Optional cache store (`undefined` when `cache: false`). */
  readonly #cache: DeriveCache<R> | undefined
  /** Optional cache key prefix. */
  readonly #keyPrefix: string | undefined
  /** Optional cache TTL in milliseconds. */
  readonly #ttl: number | undefined
  /** Current reactive async snapshot. */
  #snapshot: IAsyncDeriveSnapshot<R> = { status: 'loading' }
  /** Monotonic run sequence counter dropping superseded resolutions. */
  #seq = 0
  /** Active `AbortController` for the current in-flight run, if any. */
  #controller: AbortController | undefined
  /** Registered subscribers notified on snapshot changes. */
  readonly #listeners = new Set<() => void>()

  /** Creates an async derive controller over `compute` with optional cache settings. */
  constructor(
    compute: (deps: D, ctx: IAsyncDeriveContext) => Promise<R>,
    options?: IAsyncDeriveOptions<R>
  ) {
    this.#compute = compute
    this.#cache = options?.cache === false ? undefined : options?.cache
    this.#keyPrefix = options?.keyPrefix
    this.#ttl = options?.ttl
  }

  /** Returns the current immutable async derive snapshot. */
  get = (): IAsyncDeriveSnapshot<R> => this.#snapshot

  /** Subscribes to snapshot updates and returns an unsubscribe handle. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return detachDeriveListener(this.#listeners, listener)
  }

  /**
   * Starts evaluating `deps` and `params`, aborting any previous in-flight run first. Returns a
   * promise settling once this run finishes (or immediately on cache hit).
   */
  async run(deps: D, params?: Readonly<Record<string, unknown>>): Promise<IAsyncDeriveSnapshot<R>> {
    this.#controller?.abort()
    this.#controller = undefined

    /** Deterministic cache key when caching is enabled. */
    const cacheKey =
      this.#cache !== undefined ? buildDeriveCacheKey(this.#keyPrefix, deps, params) : undefined
    if (this.#cache !== undefined && cacheKey !== undefined) {
      /** Existing fresh cache entry, if any. */
      const hit = this.#cache.get(cacheKey)
      if (hit.hit) {
        this.#seq += 1
        this.#set({ status: 'ready', data: hit.value })
        return this.#snapshot
      }
    }

    /** Fresh AbortController owned by this invocation. */
    const controller = new AbortController()
    this.#controller = controller
    /** Sequence token identifying this invocation. */
    const seq = ++this.#seq
    this.#set(
      this.#snapshot.data === undefined
        ? { status: 'loading' }
        : { status: 'loading', data: this.#snapshot.data }
    )

    try {
      /** Resolved async derive output. */
      const data = await this.#compute(deps, { signal: controller.signal, params })
      if (controller.signal.aborted || seq !== this.#seq) return this.#snapshot
      if (this.#cache !== undefined && cacheKey !== undefined) {
        this.#cache.set(cacheKey, data, this.#ttl)
      }
      this.#set({ status: 'ready', data })
    } catch (error) {
      if (controller.signal.aborted || seq !== this.#seq) return this.#snapshot
      /** Normalized Error instance preserving original cause when non-Error. */
      const normalized = error instanceof Error ? error : new Error(String(error), { cause: error })
      this.#set({ status: 'error', error: normalized })
    } finally {
      if (this.#controller === controller) this.#controller = undefined
    }
    return this.#snapshot
  }

  /** Aborts any active in-flight computation and prevents stale updates from committing. */
  abort(): void {
    this.#seq += 1
    this.#controller?.abort()
    this.#controller = undefined
  }

  /** Aborts active work and clears all subscribers. */
  dispose(): void {
    this.abort()
    this.#listeners.clear()
  }

  /** Publishes `next` and notifies all registered subscribers. */
  #set(next: IAsyncDeriveSnapshot<R>): void {
    this.#snapshot = next
    for (const listener of this.#listeners) listener()
  }
}
