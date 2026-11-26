// @vitest-environment jsdom
import { act, useSyncExternalStore } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  invalidateAhooksTag,
  runAhooksWrite,
  useAhooksRead
} from '../../part-plugin-query-ahooks/src/runtime.ts'
import {
  createTanstackQueryClient,
  invalidateTanstackTag,
  runTanstackMutation,
  TanstackQueryProvider,
  useTanstackRead
} from '../../part-plugin-query-tanstack/src/runtime.tsx'
import {
  invalidateResourceTags,
  registerResourceTags,
  ResourceRead,
  runResourceWrite,
  unregisterResourceTags,
  type IResourceOpContext,
  type ISnapshot
} from '../src/index.ts'

/** Enables React 19 `act(...)` warnings/flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point cleaned up after each test. */
let container: HTMLDivElement
/** Active React root unmounted after each test. */
let root: Root

beforeEach(() => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
})

/** No-op Promise executor backing `NEVER_SETTLING_PROMISE`. */
function noopExecutor(): void {}

/** Shared pending promise used to test in-flight abort behavior without nested executors. */
const NEVER_SETTLING_PROMISE = new Promise<readonly string[]>(noopExecutor)

/** Deferred promise helper for deterministic loading/abort timing. */
function createDeferred<T>() {
  return Promise.withResolvers<T>()
}

/** Stateful list fixture supporting initial deferred load, writes, and tag-triggered refetches. */
class DeferredListFixture {
  /** Backing order records mutated by write commands. */
  #items: string[] = []
  /** Deferred promise held open until the test verifies the loading slot. */
  #firstLoad = createDeferred<readonly string[]>()
  /** Number of read attempts observed so far. */
  #calls = 0

  /** Read operation returning the initial deferred promise once, then snapshots of `#items`. */
  readonly load = async (): Promise<readonly string[]> => {
    this.#calls += 1
    if (this.#calls === 1) return this.#firstLoad.promise
    return [...this.#items]
  }

  /** Write operation appending one order name to `#items`. */
  readonly append = async (name: string): Promise<string> => {
    this.#items = [...this.#items, name]
    return name
  }

  /** Resolves the initial deferred load with the given records. */
  resolveInitial(initial: readonly string[]): void {
    this.#firstLoad.resolve(initial)
  }

  /** Replaces the backing order list directly for explicit tag-invalidation checks. */
  setItems(next: readonly string[]): void {
    this.#items = [...next]
  }
}

/** Read fixture that records the received `AbortSignal` and stays pending until aborted. */
class PendingAbortFixture {
  /** Last `AbortSignal` passed into `load`. */
  signal: AbortSignal | undefined = undefined

  /** Pending read operation recording `ctx.signal`. */
  readonly load = (ctx: IResourceOpContext): Promise<readonly string[]> => {
    this.signal = ctx.signal
    return NEVER_SETTLING_PROMISE
  }
}

/** Flaky read fixture failing until the configured attempt threshold, then resolving. */
class FlakyReadFixture {
  /** Number of load attempts executed so far. */
  attempts = 0
  /** Attempt index on which the read succeeds. */
  readonly #succeedOnAttempt: number
  /** Error message thrown on transient failures. */
  readonly #errorMessage: string
  /** Result payload returned once recovered. */
  readonly #recovered: readonly string[]

  /** Creates a flaky loader that fails before `succeedOnAttempt` and resolves thereafter. */
  constructor(succeedOnAttempt: number, errorMessage: string, recovered: readonly string[]) {
    this.#succeedOnAttempt = succeedOnAttempt
    this.#errorMessage = errorMessage
    this.#recovered = recovered
  }

  /** Flaky read operation verifying retry recovery. */
  readonly load = async (): Promise<readonly string[]> => {
    this.attempts += 1
    if (this.attempts < this.#succeedOnAttempt) throw new Error(this.#errorMessage)
    return this.#recovered
  }
}

/** Read fixture that always rejects with a deterministic `Error` message. */
class FailingReadFixture {
  /** Error message thrown on every read attempt. */
  readonly #errorMessage: string

  /** Creates a perpetually failing loader with `errorMessage`. */
  constructor(errorMessage: string) {
    this.#errorMessage = errorMessage
  }

  /** Failing read operation verifying error-slot rendering. */
  readonly load = async (): Promise<readonly string[]> => {
    throw new Error(this.#errorMessage)
  }
}

/** Shared status-slot view rendering loading, error, empty, or ready item list. */
function StatusSlotView(props: {
  readonly status: 'loading' | 'ready' | 'error'
  readonly data?: readonly string[]
  readonly error?: Error
}) {
  if (props.status === 'loading') return <div data-testid="slot">loading-slot</div>
  if (props.status === 'error') {
    return <div data-testid="slot">error-slot:{props.error?.message}</div>
  }
  if (props.data === undefined || props.data.length === 0) {
    return <div data-testid="slot">empty-slot</div>
  }
  return <div data-testid="slot">ready:{props.data.join(',')}</div>
}

/** Component consuming built-in `ResourceRead` via `useSyncExternalStore`. */
function BuiltinResourceHarness(props: { readonly read: ResourceRead<readonly string[]> }) {
  props.read.ensure()
  /** Current built-in resource snapshot. */
  const snap: ISnapshot<readonly string[]> = useSyncExternalStore(
    props.read.subscribe,
    props.read.get
  )
  return <StatusSlotView status={snap.status} data={snap.data} error={snap.error} />
}

/** Component consuming TanStack Query `useTanstackRead`. */
function TanstackResourceHarness(props: {
  readonly queryKey: readonly string[]
  readonly fn: (ctx: IResourceOpContext) => Promise<readonly string[]>
  readonly tags?: readonly string[]
  readonly retry?: number | boolean
  readonly retryDelay?: number
}) {
  /** Normalized TanStack read snapshot. */
  const snap = useTanstackRead<readonly string[]>({
    id: 'orders.list',
    queryKey: props.queryKey,
    fn: props.fn as (...args: never[]) => Promise<readonly string[]>,
    tags: props.tags,
    retry: props.retry,
    retryDelay: props.retryDelay
  })
  return <StatusSlotView status={snap.status} data={snap.data} error={snap.error} />
}

/** Component consuming ahooks `useAhooksRead`. */
function AhooksResourceHarness(props: {
  readonly readKey: string
  readonly fn: (ctx: IResourceOpContext) => Promise<readonly string[]>
  readonly tags?: readonly string[]
  readonly retry?: number
  readonly retryDelay?: number
}) {
  /** Normalized ahooks read snapshot. */
  const snap = useAhooksRead<readonly string[]>({
    key: props.readKey,
    fn: props.fn as (...args: never[]) => Promise<readonly string[]>,
    tags: props.tags,
    retry: props.retry,
    retryDelay: props.retryDelay
  })
  return <StatusSlotView status={snap.status} data={snap.data} error={snap.error} />
}

/** Reads the rendered status slot text inside `container`. */
function slotText(): string {
  return container.querySelector('[data-testid="slot"]')?.textContent ?? ''
}

describe('Resource engines parity (builtin, TanStack Query, ahooks)', () => {
  it('passes read, command, tag invalidation, abort, retry, and status slots on built-in engine', async () => {
    /** Stateful list fixture backing the built-in read and write operations. */
    const fixture = new DeferredListFixture()
    /** Built-in resource read under test. */
    const read = new ResourceRead<readonly string[]>('orders.list', fixture.load)
    registerResourceTags(read, ['orders'])

    try {
      await act(async () => {
        root.render(<BuiltinResourceHarness read={read} />)
      })
      expect(slotText()).toBe('loading-slot')

      await act(async () => {
        fixture.resolveInitial([])
      })
      await vi.waitFor(() => expect(slotText()).toBe('empty-slot'))

      // Command mutates backing state and invalidates the `orders` tag.
      await runResourceWrite([read], fixture.append, 'ORD-1')
      await act(async () => {
        invalidateResourceTags(['orders'])
      })
      await vi.waitFor(() => expect(slotText()).toBe('ready:ORD-1'))

      // Abort cancels an in-flight read cleanly via AbortSignal.
      /** Pending fixture capturing the active abort signal. */
      const abortFixture = new PendingAbortFixture()
      /** Slow read aborted before settling. */
      const slow = new ResourceRead<readonly string[]>('orders.slow', abortFixture.load)
      slow.ensure()
      expect(abortFixture.signal?.aborted).toBe(false)
      slow.abort()
      expect(abortFixture.signal?.aborted).toBe(true)

      // Retry succeeds on 3rd attempt when retry: 2 is configured.
      /** Flaky fixture succeeding on attempt 3. */
      const flakyFixture = new FlakyReadFixture(3, 'transient', ['recovered'])
      /** Flaky read succeeding on attempt 3. */
      const flaky = new ResourceRead<readonly string[]>('orders.flaky', flakyFixture.load, {
        retry: 2,
        retryDelayMs: 5
      })
      await act(async () => {
        root.render(<BuiltinResourceHarness read={flaky} />)
      })
      await vi.waitFor(() => expect(slotText()).toBe('ready:recovered'))
      expect(flakyFixture.attempts).toBe(3)

      // Exhausted retries render error slot preserving the original Error message.
      /** Perpetual failure fixture for error-slot verification. */
      const failingFixture = new FailingReadFixture('server down')
      /** Failing read with zero retries. */
      const failing = new ResourceRead<readonly string[]>('orders.fail', failingFixture.load)
      await act(async () => {
        root.render(<BuiltinResourceHarness read={failing} />)
      })
      await vi.waitFor(() => expect(slotText()).toBe('error-slot:server down'))
    } finally {
      unregisterResourceTags(read, ['orders'])
    }
  })

  it('passes read, command, tag invalidation, abort, retry, and status slots on TanStack Query engine', async () => {
    /** Isolated QueryClient for this test run. */
    const client = createTanstackQueryClient()
    /** Stateful list fixture backing TanStack Query read and mutation. */
    const fixture = new DeferredListFixture()

    await act(async () => {
      root.render(
        <TanstackQueryProvider client={client}>
          <TanstackResourceHarness
            queryKey={['orders', 'list']}
            fn={fixture.load}
            tags={['orders']}
          />
        </TanstackQueryProvider>
      )
    })
    expect(slotText()).toBe('loading-slot')

    await act(async () => {
      fixture.resolveInitial([])
    })
    await vi.waitFor(() => expect(slotText()).toBe('empty-slot'))

    // Command + tag invalidation refetches active query.
    await act(async () => {
      await runTanstackMutation(
        {
          client,
          fn: fixture.append as (...args: never[]) => Promise<string>,
          invalidatesTags: ['orders']
        },
        'ORD-TS-1'
      )
    })
    await vi.waitFor(() => expect(slotText()).toBe('ready:ORD-TS-1'))

    // Explicit tag invalidation helper also triggers refresh.
    fixture.setItems(['ORD-TS-1', 'ORD-TS-2'])
    await act(async () => {
      await invalidateTanstackTag('orders', client)
    })
    await vi.waitFor(() => expect(slotText()).toBe('ready:ORD-TS-1,ORD-TS-2'))

    // Abort cancels the in-flight query signal on `cancelQueries`.
    /** Pending fixture recording the cancellable TanStack query signal. */
    const abortFixture = new PendingAbortFixture()
    await act(async () => {
      root.render(
        <TanstackQueryProvider client={client}>
          <TanstackResourceHarness queryKey={['orders', 'abortable']} fn={abortFixture.load} />
        </TanstackQueryProvider>
      )
    })
    await vi.waitFor(() => expect(abortFixture.signal).toBeDefined())
    expect(abortFixture.signal?.aborted).toBe(false)
    await act(async () => {
      await client.cancelQueries({ queryKey: ['orders', 'abortable'] })
    })
    expect(abortFixture.signal?.aborted).toBe(true)

    // Retry recovers on 3rd attempt when retry: 2 is configured.
    /** Flaky fixture succeeding on attempt 3. */
    const flakyFixture = new FlakyReadFixture(3, 'transient-ts', ['ts-recovered'])
    await act(async () => {
      root.render(
        <TanstackQueryProvider client={client}>
          <TanstackResourceHarness
            queryKey={['orders', 'retry']}
            retry={2}
            retryDelay={5}
            fn={flakyFixture.load}
          />
        </TanstackQueryProvider>
      )
    })
    await vi.waitFor(() => expect(slotText()).toBe('ready:ts-recovered'))
    expect(flakyFixture.attempts).toBe(3)

    // Error slot displays native error message.
    /** Perpetual failure fixture for TanStack error-slot verification. */
    const failingFixture = new FailingReadFixture('ts failed')
    await act(async () => {
      root.render(
        <TanstackQueryProvider client={client}>
          <TanstackResourceHarness
            queryKey={['orders', 'error']}
            retry={false}
            fn={failingFixture.load}
          />
        </TanstackQueryProvider>
      )
    })
    await vi.waitFor(() => expect(slotText()).toBe('error-slot:ts failed'))
  })

  it('passes read, command, tag invalidation, abort, retry, and status slots on ahooks engine', async () => {
    /** Stateful list fixture backing ahooks read and write operations. */
    const fixture = new DeferredListFixture()

    await act(async () => {
      root.render(
        <AhooksResourceHarness
          readKey="orders.ahooks.list"
          fn={fixture.load}
          tags={['ahooks-orders']}
        />
      )
    })
    expect(slotText()).toBe('loading-slot')

    await act(async () => {
      fixture.resolveInitial([])
    })
    await vi.waitFor(() => expect(slotText()).toBe('empty-slot'))

    // Command + tag invalidation refetches active ahooks read.
    await act(async () => {
      await runAhooksWrite(
        {
          key: 'orders.ahooks.add',
          fn: fixture.append as (...args: never[]) => Promise<string>,
          invalidatesTags: ['ahooks-orders']
        },
        'ORD-AH-1'
      )
    })
    await vi.waitFor(() => expect(slotText()).toBe('ready:ORD-AH-1'))

    // Explicit tag invalidation helper refreshes subscribed ahooks reads.
    fixture.setItems(['ORD-AH-1', 'ORD-AH-2'])
    await act(async () => {
      invalidateAhooksTag('ahooks-orders')
    })
    await vi.waitFor(() => expect(slotText()).toBe('ready:ORD-AH-1,ORD-AH-2'))

    // Abort cancels the in-flight AbortSignal when component unmounts.
    /** Pending fixture recording the in-flight ahooks AbortSignal. */
    const abortFixture = new PendingAbortFixture()
    await act(async () => {
      root.render(
        <AhooksResourceHarness
          key="abortable"
          readKey="orders.ahooks.abort"
          fn={abortFixture.load}
        />
      )
    })
    await vi.waitFor(() => expect(abortFixture.signal).toBeDefined())
    expect(abortFixture.signal?.aborted).toBe(false)
    await act(async () => {
      root.render(<div />)
    })
    expect(abortFixture.signal?.aborted).toBe(true)

    // Retry recovers on 3rd attempt when retry: 2 is configured.
    /** Flaky fixture succeeding on attempt 3. */
    const flakyFixture = new FlakyReadFixture(3, 'transient-ah', ['ah-recovered'])
    await act(async () => {
      root.render(
        <AhooksResourceHarness
          key="retry"
          readKey="orders.ahooks.retry"
          retry={2}
          retryDelay={10}
          fn={flakyFixture.load}
        />
      )
    })
    await vi.waitFor(() => expect(slotText()).toBe('ready:ah-recovered'))
    expect(flakyFixture.attempts).toBe(3)

    // Error slot renders native error message when request fails.
    /** Perpetual failure fixture for ahooks error-slot verification. */
    const failingFixture = new FailingReadFixture('ahooks failed')
    await act(async () => {
      root.render(
        <AhooksResourceHarness key="err" readKey="orders.ahooks.error" fn={failingFixture.load} />
      )
    })
    await vi.waitFor(() => expect(slotText()).toBe('error-slot:ahooks failed'))
  })
})
