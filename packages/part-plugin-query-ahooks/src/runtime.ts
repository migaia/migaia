/**
 * Ahooks `useRequest` adapter runtime (`plugins/query-ahooks/runtime.ts`). Wraps real
 * `ahooks@3.11.0` `useRequest` with normalized read snapshots (`useAhooksRead`,
 * `useAhooksReadSelect`), write hooks (`useAhooksWrite`), imperative write runner
 * (`runAhooksWrite`), and a tag/key invalidation event bus triggering `refresh()` across matching
 * reads.
 */
import { useCallback, useEffect, useRef } from 'react'
import { useRequest } from 'ahooks'
import {
  callReadOp,
  callWriteOp,
  CoreErrorCode,
  createCoreError,
  createOpContext,
  registerTagInvalidator,
  reportError
} from '@migaia/part-runtime'

/** Normalized read snapshot contract shared across all query engine plugins. */
export type IAhooksReadSnapshot<T = unknown> = {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: T
  readonly error?: Error
  readonly refetch: () => Promise<void>
  readonly cancel: () => void
}

/** Options accepted by `useAhooksRead` and `useAhooksReadSelect`. */
export type IAhooksReadOptions<T = unknown> = {
  /** Stable resource read key (`<resource>.<op>`). */
  readonly key: string
  /** Resource read operation function accepting optional `IResourceOpContext`. */
  readonly fn: (...args: never[]) => Promise<T>
  /** Optional invalidation tags subscribed on the invalidation bus. */
  readonly tags?: readonly string[]
  /** Optional retry count forwarded to ahooks `useRequest` `retryCount`. */
  readonly retry?: number
  /** Optional retry interval in milliseconds forwarded to ahooks `useRequest` `retryInterval`. */
  readonly retryDelay?: number
}

/** Options accepted by `useAhooksWrite` and `runAhooksWrite`. */
export type IAhooksWriteOptions<A = unknown, R = unknown> = {
  /** Stable operation key (`<resource>.<op>`) used for error diagnostics. */
  readonly key: string
  /** Resource write operation function accepting `(args, opCtx)`. */
  readonly fn: (...args: never[]) => Promise<R>
  /** Read keys (`<resource>.<op>`) refreshed after this write succeeds. */
  readonly invalidates?: readonly string[]
  /** Invalidation tags whose subscribed reads refresh after this write succeeds. */
  readonly invalidatesTags?: readonly string[]
  /** Phantom type anchor for write argument inference. */
  readonly _argHint?: A
}

/** Return shape of `useAhooksWrite`. */
export type IAhooksWriteResult<A = unknown, R = unknown> = {
  readonly run: (args: A) => Promise<R>
  readonly loading: boolean
  readonly data?: R
  readonly error?: Error
}

/** No-op transformer normalizing `refreshAsync()` into `Promise<void>`. */
function ignoreRefreshResult(): void {
  /* intentionally empty */
}

/**
 * Preserves native `Error` instances or wraps non-Error rejections as coded `RESOURCE_LOAD_FAILED`
 * errors.
 */
function normalizeAhooksError(key: string, error: unknown): Error {
  if (error instanceof Error) return error
  return createCoreError(CoreErrorCode.RESOURCE_LOAD_FAILED, `ahooks query "${key}" failed`, error)
}

/** Adds `callback` into a keyed Set bucket inside `index`. */
function addIndexedListener(
  index: Map<string, Set<() => void>>,
  key: string,
  callback: () => void
): void {
  /** Existing listener bucket for `key`, if any. */
  let bucket = index.get(key)
  if (bucket === undefined) {
    bucket = new Set<() => void>()
    index.set(key, bucket)
  }
  bucket.add(callback)
}

/** Removes `callback` from a keyed Set bucket and prunes empty buckets. */
function removeIndexedListener(
  index: Map<string, Set<() => void>>,
  key: string,
  callback: () => void
): void {
  /** Listener bucket for `key`, if registered. */
  const bucket = index.get(key)
  if (bucket === undefined) return
  bucket.delete(callback)
  if (bucket.size === 0) index.delete(key)
}

/** Collects all callbacks registered for `key` into `target` without duplicates. */
function collectListeners(
  index: Map<string, Set<() => void>>,
  key: string,
  target: Set<() => void>
): void {
  /** Listener bucket for `key`, if registered. */
  const bucket = index.get(key)
  if (bucket === undefined) return
  for (const listener of bucket) target.add(listener)
}

/**
 * Key- and tag-indexed invalidation bus connecting ahooks mutations and mounted `useAhooksRead`
 * hooks in O(1) per registration and O(matches) per invalidation.
 */
export class AhooksInvalidationBus {
  /** Map from `<resource>.<op>` key to mounted `refresh` callbacks. */
  readonly #byKey = new Map<string, Set<() => void>>()
  /** Map from tag name to mounted `refresh` callbacks. */
  readonly #byTag = new Map<string, Set<() => void>>()

  /**
   * Subscribes a `refresh` callback under `key` and all `tags`; returns an idempotent unsubscribe
   * handle.
   */
  subscribe(key: string, tags: readonly string[], refresh: () => void): () => void {
    /** Snapshot copy of tags so unsubscribe always removes exact subscribed entries. */
    const subscribedTags = [...tags]
    addIndexedListener(this.#byKey, key, refresh)
    for (const tag of subscribedTags) {
      addIndexedListener(this.#byTag, tag, refresh)
    }
    return () => {
      removeIndexedListener(this.#byKey, key, refresh)
      for (const tag of subscribedTags) {
        removeIndexedListener(this.#byTag, tag, refresh)
      }
    }
  }

  /** Triggers `refresh()` on every mounted read matching `key`. */
  invalidateKey(key: string): void {
    this.invalidateTargets([key], undefined)
  }

  /** Triggers `refresh()` on every mounted read carrying `tag`. */
  invalidateTag(tag: string): void {
    this.invalidateTargets(undefined, [tag])
  }

  /**
   * Triggers `refresh()` once per distinct mounted read matching any key in `keys` or tag in
   * `tags`. Isolates failing callbacks via `reportError`.
   */
  invalidateTargets(keys?: readonly string[], tags?: readonly string[]): void {
    /** Deduplicated set of matching `refresh` callbacks to invoke once. */
    const targets = new Set<() => void>()
    if (keys !== undefined) {
      for (const key of keys) collectListeners(this.#byKey, key, targets)
    }
    if (tags !== undefined) {
      for (const tag of tags) collectListeners(this.#byTag, tag, targets)
    }
    for (const refresh of targets) {
      try {
        refresh()
      } catch (error) {
        reportError(
          createCoreError(
            CoreErrorCode.RESOURCE_LOAD_FAILED,
            'ahooks invalidation refresh threw',
            error
          )
        )
      }
    }
  }
}

/**
 * Shared module-level invalidation bus used by `useAhooksRead`, `useAhooksWrite`, and
 * `runAhooksWrite`.
 */
export const ahooksInvalidationBus = new AhooksInvalidationBus()

// Bridge global `invalidateResourceTags` calls into the shared ahooks invalidation bus.
registerTagInvalidator((tags) => {
  ahooksInvalidationBus.invalidateTargets(undefined, tags)
})

/** Invalidates every mounted ahooks read registered under `key`. */
export function invalidateAhooksKey(key: string): void {
  ahooksInvalidationBus.invalidateKey(key)
}

/** Invalidates every mounted ahooks read registered under `tag`. */
export function invalidateAhooksTag(tag: string): void {
  ahooksInvalidationBus.invalidateTag(tag)
}

/** Invalidates every mounted ahooks read matching any key in `keys` or tag in `tags`. */
export function invalidateAhooksTargets(keys?: readonly string[], tags?: readonly string[]): void {
  ahooksInvalidationBus.invalidateTargets(keys, tags)
}

/** Returns a cleanup callback aborting and clearing `controllerRef` on unmount. */
function createAbortCleanup(controllerRef: { current: AbortController | null }): () => void {
  return () => {
    controllerRef.current?.abort()
    controllerRef.current = null
  }
}

/**
 * Executes an ahooks `useRequest`-backed resource read, subscribes its `refresh` handle to the
 * key/tag invalidation bus, and returns a normalized `{ status, data?, error?, refetch }`
 * snapshot.
 */
export function useAhooksRead<T>(options: IAhooksReadOptions<T>): IAhooksReadSnapshot<T> {
  /** Tracks whether the initial request has settled at least once (supports `undefined` payloads). */
  const settledRef = useRef(false)
  /** Active AbortController cancelled on superseded request, explicit cancel, or unmount. */
  const controllerRef = useRef<AbortController | null>(null)
  /**
   * Native ahooks `useRequest` instance executing `options.fn` with an abortable
   * `IResourceOpContext`.
   */
  const req = useRequest<T, []>(
    () => {
      controllerRef.current?.abort()
      /** Fresh AbortController owned by this request attempt. */
      const controller = new AbortController()
      controllerRef.current = controller
      return callReadOp(options.fn, createOpContext(controller.signal))
    },
    {
      ...(options.retry === undefined ? {} : { retryCount: options.retry }),
      ...(options.retryDelay === undefined ? {} : { retryInterval: options.retryDelay }),
      onSuccess: () => {
        settledRef.current = true
      },
      onError: () => {
        settledRef.current = true
      }
    }
  )
  /** Stable tag key string for effect dependency tracking. */
  const tagSignature = options.tags ? options.tags.join('\0') : ''

  useEffect(() => {
    return ahooksInvalidationBus.subscribe(options.key, options.tags ?? [], req.refresh)
  }, [options.key, tagSignature, req.refresh])

  useEffect(() => createAbortCleanup(controllerRef), [])

  /** Stable refetch wrapper returning `Promise<void>`. */
  const refetch = useCallback(
    () => req.refreshAsync().then(ignoreRefreshResult, ignoreRefreshResult),
    [req.refreshAsync]
  )

  /** Stable cancel wrapper aborting the in-flight AbortSignal and cancelling ahooks tracking. */
  const cancel = useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = null
    req.cancel()
  }, [req.cancel])

  if (req.error !== undefined) {
    return {
      status: 'error',
      ...(req.data === undefined ? {} : { data: req.data }),
      error: normalizeAhooksError(options.key, req.error),
      refetch,
      cancel
    }
  }
  if (req.data === undefined && (!settledRef.current || req.loading)) {
    return { status: 'loading', refetch, cancel }
  }
  return {
    status: 'ready',
    data: req.data,
    refetch,
    cancel
  }
}

/**
 * Subscribes to a selected field of an ahooks-backed resource read snapshot so generated pages
 * consume `{ resource: 'res.op.field' }` identically across query engines.
 */
export function useAhooksReadSelect<T, R>(
  options: IAhooksReadOptions<T>,
  select: (snapshot: IAhooksReadSnapshot<T>) => R
): R {
  /** Normalized snapshot returned by `useAhooksRead`. */
  const snapshot = useAhooksRead(options)
  return select(snapshot)
}

/**
 * Wraps a resource write operation in ahooks manual `useRequest` and triggers key/tag invalidation
 * across subscribed reads after success.
 */
export function useAhooksWrite<A = unknown, R = unknown>(
  options: IAhooksWriteOptions<A, R>
): IAhooksWriteResult<A, R> {
  /** Manual ahooks `useRequest` instance for write execution. */
  const req = useRequest<R, [A]>((args: A) => callWriteOp(options.fn, args, createOpContext()), {
    manual: true,
    onSuccess: () => {
      ahooksInvalidationBus.invalidateTargets(options.invalidates, options.invalidatesTags)
    }
  })
  return {
    run: req.runAsync,
    loading: req.loading,
    ...(req.data === undefined ? {} : { data: req.data }),
    ...(req.error === undefined ? {} : { error: normalizeAhooksError(options.key, req.error) })
  }
}

/**
 * Executes a resource write operation imperatively (from `wiring.ts` effects) and triggers
 * `refresh()` on all mounted ahooks reads matching `options.invalidates` and
 * `options.invalidatesTags`.
 */
export async function runAhooksWrite<A = unknown, R = unknown>(
  options: IAhooksWriteOptions<A, R>,
  args: A
): Promise<R> {
  /** Result resolved by the underlying resource write operation. */
  const result = await callWriteOp(options.fn, args, createOpContext())
  ahooksInvalidationBus.invalidateTargets(options.invalidates, options.invalidatesTags)
  return result
}

export { useRequest }
