/**
 * `@migaia/part-plugin-query-ahooks/runtime`: Real `ahooks` `useRequest` runtime adapter exposing
 * the exact same normalized snapshot contract (`{ data, loading, error, status, refetch, mutate }`)
 * as `@migaia/part-plugin-query-tanstack` across single reads (`useResourceQuery`), parallel reads
 * (`useResourceQueries`), manual mutations (`useResourceMutation`), automatic invalidation refresh,
 * `QueryEngineProvider`, and `createAhooksResourceBindings`.
 */
import { useRequest } from 'ahooks'
import {
  createContext,
  createElement,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  type ReactNode
} from 'react'

/** Normalized query key accepted by both ahooks and TanStack Query adapters. */
export type IQueryKeyInput = string | readonly unknown[]

/** Normalized resource snapshot shape identical across ahooks and TanStack Query engines. */
export type IQueryResourceSnapshot<TData = unknown, TVariables = void, TResult = unknown> = {
  /** Latest resolved data (`undefined` before first success). */
  readonly data: TData | undefined
  /** True while an initial load or active mutation is in flight. */
  readonly loading: boolean
  /** Normalized error message when failed, otherwise `undefined`. */
  readonly error: string | undefined
  /** Status discriminator aligned with `@migaia/part-runtime` `IResourceSnapshot`. */
  readonly status: 'loading' | 'ready' | 'error'
  /** Refreshes the underlying read query and returns the refreshed data. */
  readonly refetch: () => Promise<TData | undefined>
  /** Executes the underlying mutation with optional variables. */
  readonly mutate: (variables?: TVariables) => Promise<TResult>
}

/** Options for `useResourceQuery` and each entry in `useResourceQueries`. */
export type IQueryReadOptions<TData = unknown> = {
  /** Cache and invalidation key. */
  readonly queryKey: IQueryKeyInput
  /** Async reader returning the data payload. */
  readonly queryFn: () => Promise<TData>
  /** Optional gate disabling automatic execution when `false`. */
  readonly enabled?: boolean
}

/** Options for `useResourceMutation`. */
export type IQueryMutationOptions<TResult = unknown, TVariables = void> = {
  /** Async write operation. */
  readonly mutationFn: (variables: TVariables) => Promise<TResult>
  /** Read query keys automatically refreshed after the mutation resolves. */
  readonly invalidates?: readonly IQueryKeyInput[]
}

/** Props accepted by `QueryEngineProvider`. */
export type IQueryEngineProviderProps = {
  /** Optional `AhooksQueryClient` instance (falls back to a lazy per-provider client). */
  readonly client?: AhooksQueryClient
  /** Child React subtree. */
  readonly children?: ReactNode
}

/** Async operation signature accepted by `createAhooksResourceBindings`. */
export type IResourceOperationFn = (...args: never[]) => Promise<unknown>

/** Specification accepted by `createAhooksResourceBindings`. */
export type IAhooksResourceBindingsSpec<
  TOps extends Readonly<Record<string, IResourceOperationFn>>
> = {
  /** Stable resource identifier prefixing query keys. */
  readonly resourceId: string
  /** Shared `AhooksQueryClient` used for invalidation refresh. */
  readonly client: AhooksQueryClient
  /** Named async resource operations (reads and writes). */
  readonly operations: TOps
  /** Write operation -> list of read operation names to refresh on success. */
  readonly invalidates?: Readonly<Record<string, readonly (keyof TOps & string)[]>>
}

/** Typed bindings object returned by `createAhooksResourceBindings`. */
export type IResourceBindingsHandle<TOps extends Readonly<Record<string, IResourceOperationFn>>> = {
  /** Wrapped async operations that trigger invalidation automatically. */
  readonly operations: TOps
  /** Hook subscribing to a single read operation via `ahooks` `useRequest`. */
  readonly useRead: <K extends keyof TOps & string>(
    op: K,
    options?: { readonly enabled?: boolean }
  ) => IQueryResourceSnapshot<Awaited<ReturnType<TOps[K]>>>
  /** Hook subscribing to multiple read operations in parallel via `ahooks` `useRequest`. */
  readonly useReads: (
    ops: readonly (keyof TOps & string)[]
  ) => readonly IQueryResourceSnapshot<unknown>[]
  /** Hook executing a write operation via `ahooks` `useRequest({ manual: true })` with invalidation. */
  readonly useMutate: <K extends keyof TOps & string>(
    op: K
  ) => IQueryResourceSnapshot<
    Awaited<ReturnType<TOps[K]>>,
    Parameters<TOps[K]>[0],
    Awaited<ReturnType<TOps[K]>>
  >
  /** Imperatively refreshes one or more read operations on the shared client. */
  readonly invalidate: (ops: readonly (keyof TOps & string)[]) => Promise<void>
}

/** Serializes a string or tuple query key deterministically in O(n). */
function serializeQueryKey(key: IQueryKeyInput): string {
  return typeof key === 'string' ? JSON.stringify([key]) : JSON.stringify(key)
}

/** Normalizes any thrown error into a deterministic string matching the TanStack adapter. */
function formatQueryError(error: unknown): string | undefined {
  if (error === null || error === undefined) return undefined
  if (error instanceof Error) return error.message
  return String(error)
}

/** Default no-op mutate callback for read-only snapshots. */
async function noopMutate<TResult>(): Promise<TResult> {
  return undefined as TResult
}

/** Default no-op refetch callback for mutation-only snapshots. */
async function noopRefetch(): Promise<undefined> {
  return undefined
}

/** Lightweight O(1)-lookup invalidation registry coordinating ahooks `useRequest` subscribers. */
export class AhooksQueryClient {
  /** Active refresh callbacks keyed by serialized query key. */
  readonly #subscribers = new Map<string, Set<() => Promise<unknown>>>()

  /**
   * Registers a refresh callback under a pre-serialized key string and returns an unsubscribe
   * disposer.
   */
  subscribeKey(keyStr: string, refresh: () => Promise<unknown>): () => void {
    /** Existing subscriber set for `keyStr`. */
    let set = this.#subscribers.get(keyStr)
    if (!set) {
      set = new Set()
      this.#subscribers.set(keyStr, set)
    }
    set.add(refresh)
    return () => {
      /** Active set for cleanup. */
      const bucket = this.#subscribers.get(keyStr)
      if (!bucket) return
      bucket.delete(refresh)
      if (bucket.size === 0) this.#subscribers.delete(keyStr)
    }
  }

  /** Registers a refresh callback under `key` and returns an unsubscribe disposer. */
  subscribe(key: IQueryKeyInput, refresh: () => Promise<unknown>): () => void {
    return this.subscribeKey(serializeQueryKey(key), refresh)
  }

  /** Triggers refresh on every subscriber registered under any of `keys` (deduplicated in O(n)). */
  async invalidate(keys: readonly IQueryKeyInput[]): Promise<void> {
    if (keys.length === 0) return
    /** Deduplicated refresh callbacks so multi-key hooks refresh once per invalidation wave. */
    const uniqueRefreshes = new Set<() => Promise<unknown>>()
    for (const key of keys) {
      /** Subscribers registered under this key. */
      const bucket = this.#subscribers.get(serializeQueryKey(key))
      if (!bucket) continue
      for (const refresh of bucket) uniqueRefreshes.add(refresh)
    }
    if (uniqueRefreshes.size === 0) return
    await Promise.allSettled([...uniqueRefreshes].map((refresh) => refresh()))
  }
}

/** Default module-level fallback client when components mount without `QueryEngineProvider`. */
const defaultAhooksClient = new AhooksQueryClient()

/** React Context carrying the active `AhooksQueryClient`. */
const AhooksQueryClientContext = createContext<AhooksQueryClient>(defaultAhooksClient)

/** Creates an isolated `AhooksQueryClient` for one app root or test. */
export function createAhooksQueryClient(): AhooksQueryClient {
  return new AhooksQueryClient()
}

/** Provider scoping an `AhooksQueryClient` to a React subtree (identical props to TanStack). */
export function QueryEngineProvider({ client, children }: IQueryEngineProviderProps): ReactNode {
  /** Fallback client kept stable across renders when `client` prop is omitted. */
  const fallbackRef = useRef<AhooksQueryClient | undefined>(undefined)
  if (client === undefined && fallbackRef.current === undefined) {
    fallbackRef.current = createAhooksQueryClient()
  }
  /** Active client provided to descendant hooks. */
  const activeClient = client ?? fallbackRef.current!
  return createElement(AhooksQueryClientContext.Provider, { value: activeClient }, children)
}

/** Runs a batch of read queries in parallel using `Promise.allSettled`. */
function runParallelQueries<TData>(
  queries: readonly IQueryReadOptions<TData>[]
): Promise<readonly PromiseSettledResult<TData | undefined>[]> {
  return Promise.allSettled(
    queries.map((q) => (q.enabled === false ? Promise.resolve(undefined) : q.queryFn()))
  )
}

/** Single-read hook backed by real `ahooks` `useRequest` with automatic invalidation refresh. */
export function useResourceQuery<TData = unknown>(
  options: IQueryReadOptions<TData>
): IQueryResourceSnapshot<TData> {
  /** Active ahooks client for invalidation subscriptions. */
  const client = useContext(AhooksQueryClientContext)
  /** Latest queryFn ref avoiding stale closures during refresh. */
  const queryFnRef = useRef(options.queryFn)
  queryFnRef.current = options.queryFn
  /** Serialized key triggering refresh when key identity changes. */
  const keyStr = serializeQueryKey(options.queryKey)
  /** Whether automatic execution is enabled. */
  const enabled = options.enabled !== false

  /** Live ahooks `useRequest` state. */
  const req = useRequest<TData, []>(() => queryFnRef.current(), {
    manual: !enabled,
    refreshDeps: [keyStr, enabled],
    onError: () => undefined
  })

  /** Stable refresh wrapper returning latest data without rejecting unhandled promises. */
  const refetch = useCallback(async (): Promise<TData | undefined> => {
    try {
      return await req.refreshAsync()
    } catch {
      return undefined
    }
  }, [req])

  useEffect(() => client.subscribeKey(keyStr, refetch), [client, keyStr, refetch])

  /** Normalized error text. */
  const error = formatQueryError(req.error)
  /** Initial-loading flag matching TanStack Query `isLoading` (keeps stale data visible on refetch). */
  const isInitialLoading = req.loading && req.data === undefined && error === undefined
  /** Normalized status. */
  const status: 'loading' | 'ready' | 'error' =
    error !== undefined ? 'error' : isInitialLoading ? 'loading' : 'ready'

  return useMemo(
    () => ({
      data: req.data,
      loading: isInitialLoading,
      error,
      status,
      refetch,
      mutate: noopMutate
    }),
    [req.data, isInitialLoading, error, status, refetch]
  )
}

/** Creates a slot-scoped refetch function for `useResourceQueries`. */
function createSlotRefetch<TData>(
  index: number,
  refreshGroup: () => Promise<unknown>
): () => Promise<TData | undefined> {
  return async () => {
    /** Refreshed settled results. */
    const next = (await refreshGroup()) as
      | readonly PromiseSettledResult<TData | undefined>[]
      | undefined
    /** Updated entry at this index. */
    const entry = next?.[index]
    return entry && entry.status === 'fulfilled' ? entry.value : undefined
  }
}

/** Maps one settled parallel-query slot into the normalized `IQueryResourceSnapshot` shape. */
function buildSettledSlotSnapshot<TData>(
  slot: PromiseSettledResult<TData | undefined> | undefined,
  index: number,
  refreshGroup: () => Promise<unknown>
): IQueryResourceSnapshot<TData> {
  /** Refetch callback resolving the refreshed slot value at `index`. */
  const refetch = createSlotRefetch<TData>(index, refreshGroup)
  if (!slot) {
    return {
      data: undefined,
      loading: true,
      error: undefined,
      status: 'loading',
      refetch,
      mutate: noopMutate
    }
  }
  if (slot.status === 'rejected') {
    return {
      data: undefined,
      loading: false,
      error: formatQueryError(slot.reason),
      status: 'error',
      refetch,
      mutate: noopMutate
    }
  }
  return {
    data: slot.value,
    loading: false,
    error: undefined,
    status: 'ready',
    refetch,
    mutate: noopMutate
  }
}

/** Parallel multi-read hook backed by real `ahooks` `useRequest` with per-key invalidation refresh. */
export function useResourceQueries<TData = unknown>(
  queries: readonly IQueryReadOptions<TData>[]
): readonly IQueryResourceSnapshot<TData>[] {
  /** Active ahooks client for invalidation subscriptions. */
  const client = useContext(AhooksQueryClientContext)
  /** Latest query descriptors ref so refresh always invokes current functions. */
  const queriesRef = useRef(queries)
  queriesRef.current = queries
  /** Composite key signature for change detection. */
  const keysSignature = queries
    .map((q) => `${serializeQueryKey(q.queryKey)}:${String(q.enabled !== false)}`)
    .join('|')

  /** Live ahooks `useRequest` driving all parallel reads together. */
  const req = useRequest<readonly PromiseSettledResult<TData | undefined>[], []>(
    () => runParallelQueries(queriesRef.current),
    {
      manual: false,
      refreshDeps: [keysSignature],
      onError: () => undefined
    }
  )

  /** Stable group refresh callback invoked on invalidation. */
  const refreshGroup = useCallback(async (): Promise<unknown> => {
    try {
      return await req.refreshAsync()
    } catch {
      return undefined
    }
  }, [req])

  useEffect(() => {
    /** Disposers for every key subscribed in this parallel query group. */
    const disposers: (() => void)[] = []
    for (const q of queriesRef.current) {
      disposers.push(client.subscribe(q.queryKey, refreshGroup))
    }
    return () => {
      for (const dispose of disposers) dispose()
    }
  }, [client, keysSignature, refreshGroup])

  /** Settled per-slot results (undefined before initial batch settles). */
  const settled = req.data
  /** Normalized per-slot snapshots. */
  const snapshots: IQueryResourceSnapshot<TData>[] = []
  for (let i = 0; i < queries.length; i += 1) {
    snapshots.push(buildSettledSlotSnapshot(settled?.[i], i, refreshGroup))
  }
  return snapshots
}

/**
 * Manual mutation hook backed by real `ahooks` `useRequest({ manual: true })` + invalidation
 * refresh.
 */
export function useResourceMutation<TResult = unknown, TVariables = void>(
  options: IQueryMutationOptions<TResult, TVariables>
): IQueryResourceSnapshot<TResult, TVariables, TResult> {
  /** Active ahooks client for post-mutation invalidation refresh. */
  const client = useContext(AhooksQueryClientContext)
  /** Latest mutationFn ref. */
  const mutationFnRef = useRef(options.mutationFn)
  mutationFnRef.current = options.mutationFn
  /** Latest invalidates ref. */
  const invalidatesRef = useRef(options.invalidates)
  invalidatesRef.current = options.invalidates

  /** Live manual ahooks `useRequest` state. */
  const req = useRequest<TResult, [TVariables]>((variables) => mutationFnRef.current(variables), {
    manual: true,
    onError: () => undefined
  })

  /** Stable mutate callback running the write and refreshing invalidated read keys. */
  const mutate = useCallback(
    async (variables?: TVariables): Promise<TResult> => {
      /** Mutation result from `runAsync`. */
      const result = await req.runAsync(variables as TVariables)
      await client.invalidate(invalidatesRef.current ?? [])
      return result
    },
    [req, client]
  )

  /** Normalized error text. */
  const error = formatQueryError(req.error)
  /** Normalized status. */
  const status: 'loading' | 'ready' | 'error' =
    error !== undefined ? 'error' : req.loading ? 'loading' : 'ready'

  return useMemo(
    () => ({
      data: req.data,
      loading: req.loading,
      error,
      status,
      refetch: noopRefetch,
      mutate
    }),
    [req.data, req.loading, error, status, mutate]
  )
}

/** Builds a resource-scoped query key for `createAhooksResourceBindings`. */
function resourceOpKey(resourceId: string, op: string): readonly [string, string] {
  return [resourceId, op]
}

/** Wraps a write operation so it refreshes precomputed read keys on `client` after success. */
function wrapAhooksInvalidatingOperation(
  rawFn: IResourceOperationFn,
  client: AhooksQueryClient,
  invKeys: readonly IQueryKeyInput[]
): IResourceOperationFn {
  return async (...args: never[]) => {
    /** Result from underlying async operation. */
    const result = await rawFn(...args)
    await client.invalidate(invKeys)
    return result
  }
}

/** Creates a complete ahooks binding bundle matching `createTanstackResourceBindings` 1:1. */
export function createAhooksResourceBindings<
  TOps extends Readonly<Record<string, IResourceOperationFn>>
>(spec: IAhooksResourceBindingsSpec<TOps>): IResourceBindingsHandle<TOps> {
  /** Wrapped async operation map triggering invalidation after configured write operations. */
  const wrappedOps: Record<string, IResourceOperationFn> = {}
  for (const [opName, rawFn] of Object.entries(spec.operations)) {
    /** Read operations invalidated after this write succeeds. */
    const invOps = spec.invalidates?.[opName] ?? []
    if (invOps.length === 0) {
      wrappedOps[opName] = rawFn
    } else {
      /** Precomputed query keys invalidated after this write resolves. */
      const invKeys = invOps.map((readOp) => resourceOpKey(spec.resourceId, readOp))
      wrappedOps[opName] = wrapAhooksInvalidatingOperation(rawFn, spec.client, invKeys)
    }
  }

  return {
    operations: wrappedOps as TOps,
    useRead(op, options) {
      return useResourceQuery({
        queryKey: resourceOpKey(spec.resourceId, op),
        queryFn: () => spec.operations[op]() as Promise<never>,
        enabled: options?.enabled
      })
    },
    useReads(ops) {
      /** Parallel query options for requested read operation names. */
      const readOpts: IQueryReadOptions<unknown>[] = []
      for (const op of ops) {
        readOpts.push({
          queryKey: resourceOpKey(spec.resourceId, op),
          queryFn: spec.operations[op] as () => Promise<unknown>
        })
      }
      return useResourceQueries(readOpts)
    },
    useMutate(op) {
      /** Dependent read keys invalidated after this write resolves. */
      const invKeys = (spec.invalidates?.[op] ?? []).map((readOp) =>
        resourceOpKey(spec.resourceId, readOp)
      )
      return useResourceMutation({
        mutationFn: spec.operations[op] as unknown as (
          variables: Parameters<TOps[typeof op]>[0]
        ) => Promise<Awaited<ReturnType<TOps[typeof op]>>>,
        invalidates: invKeys
      })
    },
    invalidate(ops) {
      return spec.client.invalidate(ops.map((op) => resourceOpKey(spec.resourceId, op)))
    }
  }
}

export { useRequest } from 'ahooks'
