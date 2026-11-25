/**
 * Red-phase tests for `@migaia/part-plugin-query-tanstack`: verifies real `@tanstack/react-query`
 * v5 runtime (`useQuery`, `useMutation`, `useQueries`, `QueryEngineProvider`,
 * `createTanstackResourceBindings`, `invalidateQueries`) and codegen plugin definitions/emission.
 */
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createTanstackQueryClient,
  createTanstackResourceBindings,
  QueryEngineProvider,
  useResourceMutation,
  useResourceQueries,
  useResourceQuery
} from '../src/runtime.tsx'

/** Active React root cleaned up after each test. */
let activeRoot: Root | undefined
/** Active mount container cleaned up after each test. */
let activeHost: HTMLDivElement | undefined

/** Waits for async query/mutation cycles to settle in DOM. */
async function flushDom(ms = 45): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms))
}

/** Mounts a React tree into Chromium DOM. */
async function mountNode(node: React.ReactNode): Promise<HTMLDivElement> {
  activeHost = document.createElement('div')
  document.body.appendChild(activeHost)
  activeRoot = createRoot(activeHost)
  activeRoot.render(node)
  await flushDom()
  return activeHost
}

/** Props for the TanStack Query runtime test harness component. */
type ITanstackHarnessProps = {
  readonly loadItems: () => Promise<readonly string[]>
  readonly loadStats: () => Promise<number>
  readonly addItem: (name: string) => Promise<readonly string[]>
}

/** Test component exercising single read, parallel reads (`useQueries`), and invalidating mutation. */
function TanstackHarness({ loadItems, loadStats, addItem }: ITanstackHarnessProps) {
  /** Single query snapshot. */
  const itemsSnap = useResourceQuery({ queryKey: 'items', queryFn: loadItems })
  /** Parallel queries snapshot array. */
  const [pItems, pStats] = useResourceQueries<unknown>([
    { queryKey: 'items', queryFn: loadItems },
    { queryKey: 'stats', queryFn: loadStats }
  ])
  /** Mutation invalidating both `items` and `stats`. */
  const addMut = useResourceMutation<readonly string[], string>({
    mutationFn: addItem,
    invalidates: ['items', 'stats']
  })
  return (
    <div data-harness="tanstack">
      <span data-role="loading">{String(itemsSnap.loading)}</span>
      <span data-role="items">{(itemsSnap.data ?? []).join(',')}</span>
      <span data-role="parallel-items">
        {((pItems?.data as readonly string[]) ?? []).join(',')}
      </span>
      <span data-role="parallel-stats">{String(pStats?.data ?? '')}</span>
      <button
        type="button"
        data-role="add"
        onClick={() => {
          void addMut.mutate('gamma')
        }}
      >
        Add
      </button>
    </div>
  )
}

/** Props for `createTanstackResourceBindings` harness component. */
type IBindingsHarnessProps = {
  readonly bindings: ReturnType<
    typeof createTanstackResourceBindings<{
      list: () => Promise<readonly string[]>
      count: () => Promise<number>
      create: (item: string) => Promise<readonly string[]>
    }>
  >
}

/** Harness component using `createTanstackResourceBindings`. */
function BindingsHarness({ bindings }: IBindingsHarnessProps) {
  /** Read snapshot for `list`. */
  const listSnap = bindings.useRead('list')
  /** Parallel snapshots for `list` and `count`. */
  const [parList, parCount] = bindings.useReads(['list', 'count'])
  /** Mutation handle for `create`. */
  const createMut = bindings.useMutate('create')
  return (
    <div data-harness="bindings">
      <span data-role="list">{((listSnap.data as readonly string[]) ?? []).join('|')}</span>
      <span data-role="par-list">{((parList?.data as readonly string[]) ?? []).join('|')}</span>
      <span data-role="par-count">{String(parCount?.data ?? '')}</span>
      <button
        type="button"
        data-role="create"
        onClick={() => {
          void createMut.mutate('delta')
        }}
      >
        Create
      </button>
    </div>
  )
}

afterEach(() => {
  activeRoot?.unmount()
  activeRoot = undefined
  activeHost?.remove()
  activeHost = undefined
})

describe('@migaia/part-plugin-query-tanstack runtime', () => {
  it('resolves single read, parallel useQueries, and mutation cache invalidation', async () => {
    /** Mutable backing list simulating server state. */
    let rows: string[] = ['alpha', 'beta']
    /** Isolated QueryClient per test. */
    const client = createTanstackQueryClient()
    /** Mounted container element. */
    const host = await mountNode(
      <QueryEngineProvider client={client}>
        <TanstackHarness
          loadItems={async () => [...rows]}
          loadStats={async () => rows.length}
          addItem={async (name) => {
            rows = [...rows, name]
            return [...rows]
          }}
        />
      </QueryEngineProvider>
    )

    expect(host.querySelector('[data-role="items"]')?.textContent).toBe('alpha,beta')
    expect(host.querySelector('[data-role="parallel-items"]')?.textContent).toBe('alpha,beta')
    expect(host.querySelector('[data-role="parallel-stats"]')?.textContent).toBe('2')

    /** Trigger mutation and wait for automatic invalidation refresh. */
    ;(host.querySelector('[data-role="add"]') as HTMLButtonElement).click()
    await flushDom(80)

    expect(host.querySelector('[data-role="items"]')?.textContent).toBe('alpha,beta,gamma')
    expect(host.querySelector('[data-role="parallel-items"]')?.textContent).toBe('alpha,beta,gamma')
    expect(host.querySelector('[data-role="parallel-stats"]')?.textContent).toBe('3')
  })

  it('supports createTanstackResourceBindings for reads, parallel queries, and invalidates', async () => {
    /** Mutable backing list. */
    let rows: string[] = ['one']
    /** Shared client. */
    const client = createTanstackQueryClient()
    /** Created TanStack resource bindings. */
    const bindings = createTanstackResourceBindings({
      resourceId: 'orders',
      client,
      operations: {
        list: async () => [...rows],
        count: async () => rows.length,
        create: async (item: string) => {
          rows = [...rows, item]
          return [...rows]
        }
      },
      invalidates: { create: ['list', 'count'] }
    })

    /** Mounted container element. */
    const host = await mountNode(
      <QueryEngineProvider client={client}>
        <BindingsHarness bindings={bindings} />
      </QueryEngineProvider>
    )

    expect(host.querySelector('[data-role="list"]')?.textContent).toBe('one')
    expect(host.querySelector('[data-role="par-count"]')?.textContent).toBe('1')
    ;(host.querySelector('[data-role="create"]') as HTMLButtonElement).click()
    await flushDom(80)

    expect(host.querySelector('[data-role="list"]')?.textContent).toBe('one|delta')
    expect(host.querySelector('[data-role="par-list"]')?.textContent).toBe('one|delta')
    expect(host.querySelector('[data-role="par-count"]')?.textContent).toBe('2')
  })
})
