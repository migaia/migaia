/**
 * TanStack Query v5 adapter runtime (`plugins/query-tanstack/runtime.tsx`). Provides
 * `TanstackQueryProvider` (single React component in this module), shared `QueryClient` management,
 * normalized read hooks (`useTanstackRead`, `useTanstackReadSelect`), mutation hooks
 * (`useTanstackMutation`), imperative mutation runner (`runTanstackMutation`), and queryKey/tag
 * invalidation helpers backed by real `@tanstack/react-query@5.108.2`.
 */
import { useCallback, type ReactNode } from 'react'
import {
  QueryClient,
  QueryClientProvider,
  useMutation,
  useQuery,
  useQueryClient,
  type QueryKey,
  type UseMutationResult,
  type UseQueryResult
} from '@tanstack/react-query'
import {
  callReadOp,
  callWriteOp,
  CoreErrorCode,
  createCoreError,
  createOpContext,
  registerTagInvalidator
} from '@migaia/part-runtime'

/** Normalized read snapshot contract shared across all query engine plugins. */
export type ITanstackReadSnapshot<T = unknown> = {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: T
  readonly error?: Error
  readonly refetch: () => Promise<void>
}

/** Options accepted by `useTanstackRead` and `useTanstackReadSelect`. */
export type ITanstackReadOptions<T = unknown> = {
  /** Stable identifier `<resource>.<op>` used for error context. */
  readonly id: string
  /** TanStack Query cache key tuple. */
  readonly queryKey: QueryKey
  /** Resource read operation function accepting optional `IResourceOpContext`. */
  readonly fn: (...args: never[]) => Promise<T>
  /** Optional invalidation tags attached via query `meta.tags`. */
  readonly tags?: readonly string[]
  /** Optional retry count or boolean forwarded to `useQuery`. */
  readonly retry?: number | boolean
  /** Optional retry delay in milliseconds forwarded to `useQuery`. */
  readonly retryDelay?: number
}

/** Options accepted by `useTanstackMutation` and `runTanstackMutation`. */
export type ITanstackMutationOptions<A = unknown, R = unknown> = {
  /** Resource write operation function accepting `(args, opCtx)`. */
  readonly fn: (...args: never[]) => Promise<R>
  /** Query keys invalidated after the mutation succeeds. */
  readonly invalidates?: readonly QueryKey[]
  /** Invalidation tags whose matching queries are invalidated after success. */
  readonly invalidatesTags?: readonly string[]
  /** Optional explicit QueryClient override (defaults to `defaultQueryClient`). */
  readonly client?: QueryClient
  /** Phantom type anchor for input argument inference. */
  readonly _argHint?: A
}

/** Props accepted by `TanstackQueryProvider`. */
export type ITanstackQueryProviderProps = {
  /** Optional custom `QueryClient` instance; defaults to `defaultQueryClient`. */
  readonly client?: QueryClient
  /** Rendered application subtree. */
  readonly children: ReactNode
}

/** Creates a configured TanStack `QueryClient` with deterministic retry-off defaults. */
export function createTanstackQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: false
      }
    }
  })
}

/**
 * Shared default `QueryClient` connecting `TanstackQueryProvider` and imperative `wiring.ts`
 * mutations.
 */
export const defaultQueryClient: QueryClient = createTanstackQueryClient()

// Bridge global `invalidateResourceTags` calls into the shared TanStack `defaultQueryClient`.
registerTagInvalidator((tags) => {
  void invalidateTanstackTargets(defaultQueryClient, undefined, tags)
})

/** No-op fulfillment transformer converting refetch results into `Promise<void>`. */
function ignoreRefetchValue(): void {
  /* intentionally empty */
}

/**
 * Preserves native `Error` instances or wraps non-Error rejections as coded `RESOURCE_LOAD_FAILED`
 * errors.
 */
function normalizeTanstackError(id: string, error: unknown): Error {
  if (error instanceof Error) return error
  return createCoreError(CoreErrorCode.RESOURCE_LOAD_FAILED, `TanStack query "${id}" failed`, error)
}

/** Checks whether a TanStack query `meta` object carries at least one tag present in `tagSet`. */
function queryHasMatchingTag(
  meta: Readonly<Record<string, unknown>> | undefined,
  tagSet: ReadonlySet<string>
): boolean {
  if (meta === undefined) return false
  /** Candidate tags list stored on `query.meta.tags`. */
  const rawTags = meta.tags
  if (!Array.isArray(rawTags)) return false
  for (const tag of rawTags) {
    if (typeof tag === 'string' && tagSet.has(tag)) return true
  }
  return false
}

/**
 * Invalidates all queries matching `queryKeys` and/or carrying any tag in `tags` on `client`. Uses
 * `QueryClient.invalidateQueries` directly so active observers refetch immediately.
 */
export async function invalidateTanstackTargets(
  client: QueryClient = defaultQueryClient,
  queryKeys?: readonly QueryKey[],
  tags?: readonly string[]
): Promise<void> {
  /** Pending invalidation promises collected in declaration order. */
  const tasks: Promise<void>[] = []
  if (queryKeys !== undefined) {
    for (const queryKey of queryKeys) {
      tasks.push(client.invalidateQueries({ queryKey }))
    }
  }
  if (tags !== undefined && tags.length > 0) {
    /** Fast O(1)-lookup set of invalidated tag names. */
    const tagSet = new Set<string>(tags)
    tasks.push(
      client.invalidateQueries({
        predicate: (query) => queryHasMatchingTag(query.meta, tagSet)
      })
    )
  }
  if (tasks.length > 0) await Promise.all(tasks)
}

/** Invalidates a single TanStack query key on `client` (defaults to `defaultQueryClient`). */
export function invalidateTanstackKey(
  queryKey: QueryKey,
  client: QueryClient = defaultQueryClient
): Promise<void> {
  return client.invalidateQueries({ queryKey })
}

/** Invalidates every TanStack query carrying `tag` on `client` (defaults to `defaultQueryClient`). */
export function invalidateTanstackTag(
  tag: string,
  client: QueryClient = defaultQueryClient
): Promise<void> {
  return invalidateTanstackTargets(client, undefined, [tag])
}

/**
 * Normalizes a native TanStack `UseQueryResult` into the shared `{ status: 'loading' | 'ready' |
 * 'error', data?, error?, refetch }` read snapshot contract.
 */
export function useNormalizedTanstackSnapshot<T>(
  id: string,
  query: UseQueryResult<T, Error>
): ITanstackReadSnapshot<T> {
  /** Stable refetch wrapper returning `Promise<void>`. */
  const refetch = useCallback(
    () => query.refetch().then(ignoreRefetchValue, ignoreRefetchValue),
    [query.refetch]
  )
  if (query.status === 'error') {
    return {
      status: 'error',
      ...(query.data === undefined ? {} : { data: query.data }),
      error: normalizeTanstackError(id, query.error),
      refetch
    }
  }
  if (query.status === 'pending') {
    return { status: 'loading', refetch }
  }
  return {
    status: 'ready',
    data: query.data,
    refetch
  }
}

/**
 * Executes a TanStack-backed resource read via `@tanstack/react-query` `useQuery` and returns a
 * normalized `{ status: 'loading' | 'ready' | 'error', data?, error?, refetch }` snapshot.
 */
export function useTanstackRead<T>(options: ITanstackReadOptions<T>): ITanstackReadSnapshot<T> {
  /** Native TanStack Query result carrying `queryKey` and tag metadata. */
  const query = useQuery<T, Error>({
    queryKey: options.queryKey,
    queryFn: ({ signal }) => callReadOp(options.fn, createOpContext(signal)),
    meta: { tags: options.tags ?? [] },
    ...(options.retry === undefined ? {} : { retry: options.retry }),
    ...(options.retryDelay === undefined ? {} : { retryDelay: options.retryDelay })
  })
  return useNormalizedTanstackSnapshot(options.id, query)
}

/**
 * Subscribes to a selected field of a TanStack-backed resource read snapshot so generated pages
 * consume `{ resource: 'res.op.field' }` identically to built-in `useResourceSelect`.
 */
export function useTanstackReadSelect<T, R>(
  options: ITanstackReadOptions<T>,
  select: (snapshot: ITanstackReadSnapshot<T>) => R
): R {
  /** Normalized snapshot produced by `useTanstackRead`. */
  const snapshot = useTanstackRead(options)
  return select(snapshot)
}

/**
 * Executes a TanStack `useMutation` wired to `callWriteOp` and invalidates declared queryKeys and
 * tags on the active `QueryClient` upon success.
 */
export function useTanstackMutation<A = unknown, R = unknown>(
  options: ITanstackMutationOptions<A, R>
): UseMutationResult<R, Error, A> {
  /** Active QueryClient provided by `TanstackQueryProvider`. */
  const activeClient = useQueryClient(options.client)
  return useMutation<R, Error, A>({
    mutationFn: (args: A) => callWriteOp(options.fn, args, createOpContext()),
    onSuccess: () =>
      invalidateTanstackTargets(activeClient, options.invalidates, options.invalidatesTags)
  })
}

/**
 * Runs a resource write operation imperatively (from `wiring.ts` effects) and invalidates declared
 * queryKeys and tags on `options.client ?? defaultQueryClient` after success.
 */
export async function runTanstackMutation<A = unknown, R = unknown>(
  options: ITanstackMutationOptions<A, R>,
  args: A
): Promise<R> {
  /** Result resolved by the underlying resource write operation. */
  const result = await callWriteOp(options.fn, args, createOpContext())
  await invalidateTanstackTargets(
    options.client ?? defaultQueryClient,
    options.invalidates,
    options.invalidatesTags
  )
  return result
}

/**
 * Root React provider wrapping generated apps with `@tanstack/react-query`'s `QueryClientProvider`.
 * Uses `defaultQueryClient` when no explicit `client` prop is provided.
 */
export function TanstackQueryProvider(props: ITanstackQueryProviderProps): ReactNode {
  return (
    <QueryClientProvider client={props.client ?? defaultQueryClient}>
      {props.children}
    </QueryClientProvider>
  )
}

export { QueryClient, QueryClientProvider, useMutation, useQuery, useQueryClient }
