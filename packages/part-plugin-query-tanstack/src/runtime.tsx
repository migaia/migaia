/**
 * `@migaia/part-plugin-query-tanstack/runtime`: Real `@tanstack/react-query` v5 runtime adapter
 * exposing the normalized snapshot contract (`{ data, loading, error, status, refetch, mutate }`)
 * across `useResourceQuery` (`useQuery`), `useResourceQueries` (`useQueries`),
 * `useResourceMutation` (`useMutation` + `invalidateQueries`), `QueryEngineProvider`, and
 * `createTanstackResourceBindings`.
 */
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient,
  type QueryKey
} from '@tanstack/react-query'
import { createElement, useCallback, useMemo, useRef, type ReactNode } from 'react'

/** Normalized query key accepted by both TanStack Query and ahooks adapters. */
export type IQueryKeyInput = string | readonly unknown[]

/** Normalized resource snapshot shape identical across TanStack Query and ahooks engines. */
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
  /** Read query keys automatically invalidated after the mutation resolves. */
  readonly invalidates?: readonly IQueryKeyInput[]
}

/** Options accepted by `createTanstackQueryClient`. */
export type ITanstackQueryClientOptions = {
  /** Optional default stale time in milliseconds. */
  readonly defaultStaleTimeMs?: number
}

/** Props accepted by `QueryEngineProvider`. */
export type IQueryEngineProviderProps = {
  /** Optional `QueryClient` instance (falls back to a lazy per-provider client). */
  readonly client?: QueryClient
  /** Child React subtree. */
  readonly children?: ReactNode
}

/** Async operation signature accepted by `createTanstackResourceBindings`. */
export type IResourceOperationFn = (...args: never[]) => Promise<unknown>

/** Specification accepted by `createTanstackResourceBindings`. */
export type ITanstackResourceBindingsSpec<
  TOps extends Readonly<Record<string, IResourceOperationFn>>
> = {
  /** Stable resource identifier prefixing query keys. */
  readonly resourceId: string
  /** Shared TanStack `QueryClient` used for invalidation. */
  readonly client: QueryClient
  /** Named async resource operations (reads and writes). */
  readonly operations: TOps
  /** Write operation -> list of read operation names to invalidate on success. */
  readonly invalidates?: Readonly<Record<string, readonly (keyof TOps & string)[]>>
}

/** Typed bindings object returned by `createTanstackResourceBindings`. */
export type IResourceBindingsHandle<TOps extends Readonly<Record<string, IResourceOperationFn>>> = {
  /** Wrapped async operations that trigger invalidation automatically. */
  readonly operations: TOps
  /** Hook subscribing to a single read operation via `useQuery`. */
  readonly useRead: <K extends keyof TOps & string>(
    op: K,
    options?: { readonly enabled?: boolean }
  ) => IQueryResourceSnapshot<Awaited<ReturnType<TOps[K]>>>
  /** Hook subscribing to multiple read operations in parallel via `useQueries`. */
  readonly useReads: (
    ops: readonly (keyof TOps & string)[]
  ) => readonly IQueryResourceSnapshot<unknown>[]
  /** Hook executing a write operation via `useMutation` with automatic `invalidateQueries`. */
  readonly useMutate: <K extends keyof TOps & string>(
    op: K
  ) => IQueryResourceSnapshot<
    Awaited<ReturnType<TOps[K]>>,
    Parameters<TOps[K]>[0],
    Awaited<ReturnType<TOps[K]>>
  >
  /** Imperatively invalidates one or more read operations on the shared client. */
  readonly invalidate: (ops: readonly (keyof TOps & string)[]) => Promise<void>
}

/** Normalizes a string or tuple key into a TanStack `QueryKey` tuple. */
function normalizeQueryKey(key: IQueryKeyInput): QueryKey {
  return typeof key === 'string' ? [key] : key
}

/** Normalizes any thrown error into a deterministic string matching the ahooks adapter. */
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

/** Invalidates every listed query key on `client` in parallel. */
async function invalidateKeysOnClient(
  client: QueryClient,
  keys: readonly IQueryKeyInput[]
): Promise<void> {
  if (keys.length === 0) return
  await Promise.all(
    keys.map((key) => client.invalidateQueries({ queryKey: normalizeQueryKey(key) }))
  )
}

/** Creates a `QueryClient` configured for deterministic zero-diff behavior (`retry: false`). */
export function createTanstackQueryClient(options: ITanstackQueryClientOptions = {}): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false,
        refetchOnWindowFocus: false,
        ...(options.defaultStaleTimeMs !== undefined
          ? { staleTime: options.defaultStaleTimeMs }
          : {})
      },
      mutations: {
        retry: false
      }
    }
  })
}

/** Provider wrapping React subtrees with a TanStack `QueryClientProvider`. */
export function QueryEngineProvider({ client, children }: IQueryEngineProviderProps): ReactNode {
  /** Fallback client kept stable across renders when `client` prop is omitted. */
  const fallbackRef = useRef<QueryClient | undefined>(undefined)
  if (client === undefined && fallbackRef.current === undefined) {
    fallbackRef.current = createTanstackQueryClient()
  }
  /** Active `QueryClient` passed into `QueryClientProvider`. */
  const activeClient = client ?? fallbackRef.current!
  return createElement(QueryClientProvider, { client: activeClient }, children)
}

/** Single-read hook backed by real `@tanstack/react-query` `useQuery`. */
export function useResourceQuery<TData = unknown>(
  options: IQueryReadOptions<TData>
): IQueryResourceSnapshot<TData> {
  /** Live TanStack Query result. */
  const result = useQuery<TData>({
    queryKey: normalizeQueryKey(options.queryKey),
    queryFn: () => options.queryFn(),
    enabled: options.enabled
  })

  /** Stable TanStack refetch handle. */
  const rawRefetch = result.refetch
  /** Stable refetch callback returning latest data. */
  const refetch = useCallback(async (): Promise<TData | undefined> => {
    /** Refetch result from TanStack Query. */
    const next = await rawRefetch()
    return next.data
  }, [rawRefetch])

  /** Normalized error text. */
  const error = formatQueryError(result.error)
  /** Normalized status matching `@migaia/part-runtime`. */
  const status: 'loading' | 'ready' | 'error' =
    error !== undefined ? 'error' : result.isLoading ? 'loading' : 'ready'

  return useMemo(
    () => ({
      data: result.data,
      loading: result.isLoading,
      error,
      status,
      refetch,
      mutate: noopMutate
    }),
    [result.data, result.isLoading, error, status, refetch]
  )
}

/** Minimal TanStack query result slice needed to construct a normalized snapshot. */
type ITanstackResultLike<TData> = {
  readonly data: TData | undefined
  readonly isLoading: boolean
  readonly error: unknown
  readonly refetch: () => Promise<{ readonly data: TData | undefined }>
}

/** Maps one TanStack Query result into the normalized `IQueryResourceSnapshot` shape. */
function mapTanstackQueryResult<TData>(
  res: ITanstackResultLike<TData>
): IQueryResourceSnapshot<TData> {
  /** Normalized error text for this slot. */
  const error = formatQueryError(res.error)
  /** Normalized status for this slot. */
  const status: 'loading' | 'ready' | 'error' =
    error !== undefined ? 'error' : res.isLoading ? 'loading' : 'ready'
  return {
    data: res.data,
    loading: res.isLoading,
    error,
    status,
    refetch: async () => {
      /** Refetched slot result. */
      const next = await res.refetch()
      return next.data
    },
    mutate: noopMutate
  }
}

/** Parallel multi-read hook backed by real `@tanstack/react-query` `useQueries`. */
export function useResourceQueries<TData = unknown>(
  queries: readonly IQueryReadOptions<TData>[]
): readonly IQueryResourceSnapshot<TData>[] {
  /** Query descriptors formatted for TanStack `useQueries`. */
  const optionsList = queries.map((q) => ({
    queryKey: normalizeQueryKey(q.queryKey),
    queryFn: q.queryFn,
    enabled: q.enabled
  }))
  /** Live TanStack parallel query results. */
  const results = useQueries({ queries: optionsList })
  /** Normalized snapshots preserving slot order. */
  const snapshots: IQueryResourceSnapshot<TData>[] = []
  for (let i = 0; i < results.length; i += 1) {
    snapshots.push(mapTanstackQueryResult<TData>(results[i] as ITanstackResultLike<TData>))
  }
  return snapshots
}

/** Mutation hook backed by real `@tanstack/react-query` `useMutation` + `invalidateQueries`. */
export function useResourceMutation<TResult = unknown, TVariables = void>(
  options: IQueryMutationOptions<TResult, TVariables>
): IQueryResourceSnapshot<TResult, TVariables, TResult> {
  /** Active QueryClient for invalidating dependent reads. */
  const queryClient = useQueryClient()
  /** Latest invalidates list avoiding stale closures across renders. */
  const invalidatesRef = useRef(options.invalidates)
  invalidatesRef.current = options.invalidates
  /** Live TanStack mutation instance. */
  const mutation = useMutation<TResult, unknown, TVariables>({
    mutationFn: (variables) => options.mutationFn(variables),
    onSuccess: async () => {
      await invalidateKeysOnClient(queryClient, invalidatesRef.current ?? [])
    }
  })

  /** Stable mutateAsync handle. */
  const rawMutateAsync = mutation.mutateAsync
  /** Stable mutate callback resolving with the mutation output. */
  const mutate = useCallback(
    (variables?: TVariables): Promise<TResult> => rawMutateAsync(variables as TVariables),
    [rawMutateAsync]
  )

  /** Normalized error text. */
  const error = formatQueryError(mutation.error)
  /** Normalized status. */
  const status: 'loading' | 'ready' | 'error' =
    error !== undefined ? 'error' : mutation.isPending ? 'loading' : 'ready'

  return useMemo(
    () => ({
      data: mutation.data,
      loading: mutation.isPending,
      error,
      status,
      refetch: noopRefetch,
      mutate
    }),
    [mutation.data, mutation.isPending, error, status, mutate]
  )
}

/** Builds a resource-scoped query key for `createTanstackResourceBindings`. */
function resourceOpKey(resourceId: string, op: string): readonly [string, string] {
  return [resourceId, op]
}

/** Wraps a write operation so it invalidates precomputed read keys on `client` after success. */
function wrapInvalidatingOperation(
  rawFn: IResourceOperationFn,
  client: QueryClient,
  invKeys: readonly IQueryKeyInput[]
): IResourceOperationFn {
  return async (...args: never[]) => {
    /** Result from underlying async operation. */
    const result = await rawFn(...args)
    await invalidateKeysOnClient(client, invKeys)
    return result
  }
}

/**
 * Creates a complete TanStack Query binding bundle (`useRead`, `useReads`, `useMutate`,
 * `operations`, `invalidate`).
 */
export function createTanstackResourceBindings<
  TOps extends Readonly<Record<string, IResourceOperationFn>>
>(spec: ITanstackResourceBindingsSpec<TOps>): IResourceBindingsHandle<TOps> {
  /** Wrapped async operation map applying `invalidateQueries` after configured write operations. */
  const wrappedOps: Record<string, IResourceOperationFn> = {}
  for (const [opName, rawFn] of Object.entries(spec.operations)) {
    /** Read operation names invalidated by this operation. */
    const invOps = spec.invalidates?.[opName] ?? []
    if (invOps.length === 0) {
      wrappedOps[opName] = rawFn
    } else {
      /** Precomputed query keys invalidated after this write resolves. */
      const invKeys = invOps.map((readOp) => resourceOpKey(spec.resourceId, readOp))
      wrappedOps[opName] = wrapInvalidatingOperation(rawFn, spec.client, invKeys)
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
      /** Dependent read keys invalidated when this write succeeds. */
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
      return invalidateKeysOnClient(
        spec.client,
        ops.map((op) => resourceOpKey(spec.resourceId, op))
      )
    }
  }
}

export {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQueries,
  useQuery,
  useQueryClient
} from '@tanstack/react-query'
