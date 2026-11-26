import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AsyncDeriveController,
  buildDeriveCacheKey,
  DEFAULT_DERIVE_CACHE_MAX_ENTRIES,
  DeriveCache,
  evalCachedDerive,
  Store
} from '../src/index.ts'

afterEach(() => {
  vi.useRealTimers()
})

/** Creates a controllable deferred promise for async derive cancellation tests. */
function createDeferred<T>() {
  return Promise.withResolvers<T>()
}

describe('Derive caching, async cancellation, and store read isolation', () => {
  it('supports deterministic cache keys, bounded 256-entry eviction, TTL expiry, and cache: false bypass', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-11-26T00:00:00Z'))

    expect(DEFAULT_DERIVE_CACHE_MAX_ENTRIES).toBe(256)
    /** Default-capacity derive cache. */
    const cache = new DeriveCache<number>()
    /** Compute spy counting actual invocations. */
    const compute = vi.fn(
      (deps: { readonly n: number }, params?: Readonly<Record<string, unknown>>) => {
        const mult = typeof params?.mult === 'number' ? params.mult : 1
        return deps.n * mult
      }
    )

    // Cache hit with identical key prefix, deps, and params
    expect(evalCachedDerive(cache, 'total', 1000, { n: 5 }, { mult: 2 }, compute)).toBe(10)
    expect(evalCachedDerive(cache, 'total', 1000, { n: 5 }, { mult: 2 }, compute)).toBe(10)
    expect(compute).toHaveBeenCalledTimes(1)

    // Different params yield a distinct cache key
    expect(evalCachedDerive(cache, 'total', 1000, { n: 5 }, { mult: 3 }, compute)).toBe(15)
    expect(compute).toHaveBeenCalledTimes(2)
    expect(buildDeriveCacheKey('total', { n: 5 }, { mult: 2 })).not.toBe(
      buildDeriveCacheKey('total', { n: 5 }, { mult: 3 })
    )

    // After TTL expires, cache evicts lazily and recomputes
    vi.advanceTimersByTime(1001)
    expect(evalCachedDerive(cache, 'total', 1000, { n: 5 }, { mult: 2 }, compute)).toBe(10)
    expect(compute).toHaveBeenCalledTimes(3)

    // Passing `false` disables caching completely so every call recomputes
    expect(evalCachedDerive(false, 'total', 1000, { n: 5 }, { mult: 2 }, compute)).toBe(10)
    expect(evalCachedDerive(false, 'total', 1000, { n: 5 }, { mult: 2 }, compute)).toBe(10)
    expect(compute).toHaveBeenCalledTimes(5)

    // Insertion-order eviction caps cache at 256 entries
    cache.clear()
    for (let i = 0; i < 260; i += 1) {
      cache.set(`k-${i}`, i)
    }
    expect(cache.size).toBe(256)
    expect(cache.get('k-0')).toEqual({ hit: false })
    expect(cache.get('k-3')).toEqual({ hit: false })
    expect(cache.get('k-4')).toEqual({ hit: true, value: 4 })
    expect(cache.get('k-259')).toEqual({ hit: true, value: 259 })
  })

  it('aborts an in-flight async derive when parameters change and drops stale completions', async () => {
    /** Deferred handles for the first (superseded) and second (winning) runs. */
    const firstRun = createDeferred<string>()
    const secondRun = createDeferred<string>()
    /** AbortSignals observed per invocation in call order. */
    const signals: AbortSignal[] = []
    /** Invocation counter selecting which deferred to return. */
    let callCount = 0

    /** Async derive controller under test. */
    const runner = new AsyncDeriveController<{ readonly query: string }, string>((_deps, ctx) => {
      signals.push(ctx.signal)
      callCount += 1
      return callCount === 1 ? firstRun.promise : secondRun.promise
    })

    /** Snapshot transitions observed by subscribers. */
    const statuses: string[] = []
    /** Unsubscribe handle. */
    const off = runner.subscribe(() => {
      statuses.push(runner.get().status)
    })

    try {
      /** First in-flight run with `query: 'old'`. */
      const p1 = runner.run({ query: 'old' }, { page: 1 })
      expect(runner.get().status).toBe('loading')
      expect(signals[0].aborted).toBe(false)

      /** Second run superseding the first when params change to `page: 2`. */
      const p2 = runner.run({ query: 'old' }, { page: 2 })
      expect(signals[0].aborted).toBe(true)
      expect(signals[1].aborted).toBe(false)

      // Resolve superseded first run AFTER it was aborted; it must not overwrite state.
      firstRun.resolve('stale-result')
      await p1
      expect(runner.get().status).toBe('loading')
      expect(runner.get().data).toBeUndefined()

      // Resolve winning second run.
      secondRun.resolve('fresh-result')
      await p2
      expect(runner.get()).toEqual({ status: 'ready', data: 'fresh-result' })
      expect(statuses).toContain('ready')
    } finally {
      off()
      runner.dispose()
    }
  })

  it('does not recompute a derive reading only filters when an unrelated orders store changes', () => {
    /** Store declared in the derive's `reads` list. */
    const filters = new Store({ status: 'open', search: '' })
    /** Unrelated store NOT declared in the derive's `reads` list. */
    const orders = new Store({ items: ['o-1', 'o-2'] })
    /** Derive cache backing the memoized filters summary. */
    const cache = new DeriveCache<string>()
    /** Compute spy verifying recomputation only happens on `filters` changes. */
    const computeSummary = vi.fn(
      (f: { readonly status: string; readonly search: string }) => `${f.status}:${f.search}`
    )
    /** Latest computed derive output. */
    let current = evalCachedDerive(
      cache,
      'filters',
      undefined,
      filters.get(),
      undefined,
      computeSummary
    )

    /** Subscription attached strictly to the `filters` store declared in `reads`. */
    const offFilters = filters.subscribe(() => {
      current = evalCachedDerive(
        cache,
        'filters',
        undefined,
        filters.get(),
        undefined,
        computeSummary
      )
    })

    try {
      expect(current).toBe('open:')
      expect(computeSummary).toHaveBeenCalledTimes(1)

      // Mutating the unrelated `orders` store triggers zero recomputations.
      orders.set({ items: ['o-1', 'o-2', 'o-3'] })
      orders.patch([{ op: 'insert', path: 'items', at: 'end', value: 'o-4' }])
      expect(computeSummary).toHaveBeenCalledTimes(1)
      expect(current).toBe('open:')

      // Mutating `filters` recomputes once with the updated state.
      filters.setField('status', 'closed')
      expect(computeSummary).toHaveBeenCalledTimes(2)
      expect(current).toBe('closed:')
    } finally {
      offFilters()
    }
  })
})
