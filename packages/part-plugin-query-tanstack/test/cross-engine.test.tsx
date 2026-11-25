/**
 * Cross-engine equivalence tests proving zero visual or behavioral diff between
 * `@migaia/part-plugin-query-tanstack` (`useQuery` / `useMutation` / `useQueries`) and
 * `@migaia/part-plugin-query-ahooks` (`useRequest`) using the identical normalized snapshot shape
 * `{ data, loading, error, status, refetch, mutate }`.
 */
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createTanstackQueryClient,
  QueryEngineProvider as TanstackProvider,
  useResourceMutation as useTanstackMutation,
  useResourceQueries as useTanstackQueries,
  useResourceQuery as useTanstackQuery,
  type IQueryMutationOptions,
  type IQueryReadOptions,
  type IQueryResourceSnapshot
} from '../src/runtime.tsx'

/** Runtime exports expected from the sibling ahooks adapter. */
type IAhooksRuntimeModule = {
  readonly createAhooksQueryClient: () => unknown
  readonly QueryEngineProvider: React.ComponentType<{
    readonly client?: unknown
    readonly children?: React.ReactNode
  }>
  readonly useResourceQuery: <TData>(
    options: IQueryReadOptions<TData>
  ) => IQueryResourceSnapshot<TData>
  readonly useResourceQueries: <TData = unknown>(
    queries: readonly IQueryReadOptions<TData>[]
  ) => readonly IQueryResourceSnapshot<TData>[]
  readonly useResourceMutation: <TResult = unknown, TVariables = void>(
    options: IQueryMutationOptions<TResult, TVariables>
  ) => IQueryResourceSnapshot<TResult, TVariables, TResult>
}

/** Loads the sibling ahooks runtime module without crossing TypeScript package `rootDir`. */
async function loadAhooksRuntime(): Promise<IAhooksRuntimeModule> {
  /** Computed URL resolved by Vite in Chromium without tripping TS6059. */
  const peerUrl = new URL('../../part-plugin-query-ahooks/src/runtime.tsx', import.meta.url).href
  return (await import(/* @vite-ignore */ peerUrl)) as IAhooksRuntimeModule
}

/** Active roots cleaned up after each case. */
const activeRoots: Root[] = []
/** Active host containers cleaned up after each case. */
const activeHosts: HTMLDivElement[] = []

/** Waits for async query/mutation resolution and DOM updates. */
async function flushDom(ms = 80): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

/** Normalized hook engine adapter passed into the shared UI component. */
type IQueryHookEngine = {
  readonly useRead: <TData>(options: IQueryReadOptions<TData>) => IQueryResourceSnapshot<TData>
  readonly useReads: <TData = unknown>(
    queries: readonly IQueryReadOptions<TData>[]
  ) => readonly IQueryResourceSnapshot<TData>[]
  readonly useMutate: <TResult = unknown, TVariables = void>(
    options: IQueryMutationOptions<TResult, TVariables>
  ) => IQueryResourceSnapshot<TResult, TVariables, TResult>
}

/** Props for the shared engine-agnostic resource dashboard view. */
type ISharedDashboardProps = {
  readonly engine: IQueryHookEngine
  readonly loadUsers: () => Promise<readonly string[]>
  readonly loadCount: () => Promise<number>
  readonly loadFailing: () => Promise<string>
  readonly addUser: (name: string) => Promise<readonly string[]>
}

/** Engine-agnostic dashboard component consuming the normalized snapshot contract. */
function SharedDashboard({
  engine,
  loadUsers,
  loadCount,
  loadFailing,
  addUser
}: ISharedDashboardProps) {
  /** Single read snapshot. */
  const users = engine.useRead({ queryKey: 'users', queryFn: loadUsers })
  /** Parallel multi-query snapshots. */
  const [parallelUsers, parallelCount] = engine.useReads<unknown>([
    { queryKey: 'users', queryFn: loadUsers },
    { queryKey: 'count', queryFn: loadCount }
  ])
  /** Failing query snapshot verifying error normalization. */
  const failing = engine.useRead({ queryKey: 'failing', queryFn: loadFailing })
  /** Invalidating mutation handle. */
  const addMutation = engine.useMutate<readonly string[], string>({
    mutationFn: addUser,
    invalidates: ['users', 'count']
  })

  return (
    <section data-view="dashboard">
      <div data-role="status">{users.status}</div>
      <div data-role="loading">{String(users.loading)}</div>
      <div data-role="users">{(users.data ?? []).join(',')}</div>
      <div data-role="p-users">{((parallelUsers?.data as readonly string[]) ?? []).join(',')}</div>
      <div data-role="p-count">{String(parallelCount?.data ?? '')}</div>
      <div data-role="err-status">{failing.status}</div>
      <div data-role="err-msg">{failing.error ?? ''}</div>
      <button
        type="button"
        data-role="add-btn"
        onClick={() => {
          void addMutation.mutate('carol')
        }}
      >
        Add Carol
      </button>
    </section>
  )
}

/** Runs the full read + parallel read + error + mutation invalidation scenario on one engine. */
async function runQueryScenario(
  wrap: (child: React.ReactNode) => React.ReactNode,
  engine: IQueryHookEngine
): Promise<{ readonly settledHtml: string; readonly afterMutationHtml: string }> {
  /** Isolated mutable state simulating backend data. */
  let list: string[] = ['alice', 'bob']
  /** Isolated container element. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  activeHosts.push(container)
  /** React root for this engine run. */
  const root = createRoot(container)
  activeRoots.push(root)

  root.render(
    wrap(
      <SharedDashboard
        engine={engine}
        loadUsers={async () => [...list]}
        loadCount={async () => list.length}
        loadFailing={async () => {
          throw new Error('boom-503')
        }}
        addUser={async (name) => {
          list = [...list, name]
          return [...list]
        }}
      />
    )
  )

  await flushDom(100)
  /** Settled HTML before mutation. */
  const settledHtml = container.innerHTML

  /** Trigger mutation and wait for automatic invalidation refresh. */
  ;(container.querySelector('[data-role="add-btn"]') as HTMLButtonElement).click()
  await flushDom(100)
  /** Settled HTML after mutation + invalidation refresh. */
  const afterMutationHtml = container.innerHTML

  root.unmount()
  container.remove()
  return { settledHtml, afterMutationHtml }
}

afterEach(() => {
  while (activeRoots.length > 0) activeRoots.pop()?.unmount()
  while (activeHosts.length > 0) activeHosts.pop()?.remove()
})

describe('Query cross-engine equivalence (TanStack Query vs ahooks useRequest)', () => {
  it('renders byte-identical DOM for reads, parallel queries, errors, and invalidating mutations', async () => {
    /** TanStack Query client. */
    const tsClient = createTanstackQueryClient()
    /** TanStack Query scenario capture. */
    const tanstackRes = await runQueryScenario(
      (child) => <TanstackProvider client={tsClient}>{child}</TanstackProvider>,
      {
        useRead: useTanstackQuery,
        useReads: useTanstackQueries,
        useMutate: useTanstackMutation
      }
    )

    /** Ahooks runtime module + isolated client. */
    const ahMod = await loadAhooksRuntime()
    const AhooksProvider = ahMod.QueryEngineProvider
    const ahClient = ahMod.createAhooksQueryClient()
    /** Ahooks scenario capture. */
    const ahooksRes = await runQueryScenario(
      (child) => <AhooksProvider client={ahClient}>{child}</AhooksProvider>,
      {
        useRead: ahMod.useResourceQuery,
        useReads: ahMod.useResourceQueries,
        useMutate: ahMod.useResourceMutation
      }
    )

    expect(tanstackRes.settledHtml).toBe(ahooksRes.settledHtml)
    expect(tanstackRes.afterMutationHtml).toBe(ahooksRes.afterMutationHtml)
    expect(tanstackRes.settledHtml).toContain('alice,bob')
    expect(tanstackRes.settledHtml).toContain('boom-503')
    expect(tanstackRes.afterMutationHtml).toContain('alice,bob,carol')
    expect(tanstackRes.afterMutationHtml).toContain('>3<')
  })
})
