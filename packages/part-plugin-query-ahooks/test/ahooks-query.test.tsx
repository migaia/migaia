/**
 * Red-phase browser tests for `@migaia/part-plugin-query-ahooks`: verifies real `ahooks`
 * `useRequest` runtime (`QueryEngineProvider`, `useResourceQuery`, `useResourceQueries`,
 * `useResourceMutation`, `createAhooksResourceBindings`, automatic invalidation refresh).
 */
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  createAhooksQueryClient,
  createAhooksResourceBindings,
  QueryEngineProvider,
  useResourceMutation,
  useResourceQueries,
  useResourceQuery
} from '../src/runtime.tsx'

/** Active React root cleaned up after each test. */
let activeRoot: Root | undefined
/** Active mount container cleaned up after each test. */
let activeHost: HTMLDivElement | undefined

/** Waits for ahooks async execution and React commit. */
async function flushDom(ms = 60): Promise<void> {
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

/** Props for ahooks runtime harness component. */
type IAhooksHarnessProps = {
  readonly loadItems: () => Promise<readonly string[]>
  readonly loadStats: () => Promise<number>
  readonly addItem: (name: string) => Promise<readonly string[]>
}

/** Harness component exercising single read, parallel reads, and invalidating mutation. */
function AhooksHarness({ loadItems, loadStats, addItem }: IAhooksHarnessProps) {
  /** Single read snapshot. */
  const itemsSnap = useResourceQuery({ queryKey: 'items', queryFn: loadItems })
  /** Parallel reads snapshots. */
  const [pItems, pStats] = useResourceQueries<unknown>([
    { queryKey: 'items', queryFn: loadItems },
    { queryKey: 'stats', queryFn: loadStats }
  ])
  /** Manual mutation invalidating `items` and `stats`. */
  const addMut = useResourceMutation<readonly string[], string>({
    mutationFn: addItem,
    invalidates: ['items', 'stats']
  })

  return (
    <div data-harness="ahooks">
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

/** Props for `createAhooksResourceBindings` harness component. */
type IBindingsHarnessProps = {
  readonly bindings: ReturnType<
    typeof createAhooksResourceBindings<{
      list: () => Promise<readonly string[]>
      count: () => Promise<number>
      create: (item: string) => Promise<readonly string[]>
    }>
  >
}

/** Harness component using `createAhooksResourceBindings`. */
function BindingsHarness({ bindings }: IBindingsHarnessProps) {
  /** Single read snapshot. */
  const listSnap = bindings.useRead('list')
  /** Parallel reads snapshots. */
  const [parList, parCount] = bindings.useReads(['list', 'count'])
  /** Manual mutation handle. */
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

describe('@migaia/part-plugin-query-ahooks runtime', () => {
  it('resolves single read, parallel reads, and manual mutation invalidation via ahooks useRequest', async () => {
    /** Mutable backing list. */
    let rows: string[] = ['alpha', 'beta']
    /** Isolated ahooks client. */
    const client = createAhooksQueryClient()
    /** Mounted container element. */
    const host = await mountNode(
      <QueryEngineProvider client={client}>
        <AhooksHarness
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

    /** Trigger manual mutation and await invalidation refresh. */
    ;(host.querySelector('[data-role="add"]') as HTMLButtonElement).click()
    await flushDom(80)

    expect(host.querySelector('[data-role="items"]')?.textContent).toBe('alpha,beta,gamma')
    expect(host.querySelector('[data-role="parallel-items"]')?.textContent).toBe('alpha,beta,gamma')
    expect(host.querySelector('[data-role="parallel-stats"]')?.textContent).toBe('3')
  })

  it('supports createAhooksResourceBindings for reads, parallel reads, and invalidates', async () => {
    /** Mutable backing list. */
    let rows: string[] = ['one']
    /** Shared client. */
    const client = createAhooksQueryClient()
    /** Created ahooks resource bindings. */
    const bindings = createAhooksResourceBindings({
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
