// @vitest-environment jsdom
/**
 * Row subscriptions and incremental derives of `row-subscribe.ts`: a list keeps the same key array
 * while only a cell changes, one row reads its object by key (hint index first, key index after a
 * move), and an incremental derive runs synchronously or on a scheduled slot, dropping superseded
 * runs.
 */
import type { ReactNode } from 'react'
import { afterEach, describe, expect, it } from 'vitest'
import { Store, type IExternalStore } from '@migaia/part-runtime'
import type { IDeriveScheduleConfig } from '@migaia/part-host'
import {
  useIncrementalDerive,
  useStoreRowByKey,
  useStoreRowKeys,
  type IRowSubscribableStore,
  type IScheduledDeriveContext
} from '../src/runtime/row-subscribe.ts'
import { flush, mount, type IMounted } from './helpers/runtime-render.tsx'

/** Holder a probe component writes its latest hook result into. */
type IHolder<T> = { current?: T; renders?: number }

/** One list row. */
type IRow = { readonly id: string; readonly name: string }

/** List state: `rows` may be replaced by a non-array to test that path. */
type IListState = { readonly rows: unknown }

/** Roots unmounted after each test. */
const mounted: IMounted[] = []

afterEach(async () => {
  for (const root of mounted.splice(0)) await root.unmount()
})

/** Mounts `element` and tracks the root for cleanup. */
async function render(element: ReactNode): Promise<IMounted> {
  /** Mounted root. */
  const root = await mount(element)
  mounted.push(root)
  return root
}

/** Waits a few macrotasks so scheduled derive slots run, inside `act`. */
async function settleSlots(): Promise<void> {
  await flush(() => new Promise((resolve) => setTimeout(resolve, 30)))
}

/** Selects the rows field of the list state. */
function selectRows(state: IListState): unknown {
  return state.rows
}

/** Writes the ordered row keys and counts renders. */
function KeysProbe(props: {
  readonly store: IRowSubscribableStore<IListState>
  readonly out: IHolder<readonly string[]>
}) {
  props.out.current = useStoreRowKeys(props.store, selectRows, 'id')
  props.out.renders = (props.out.renders ?? 0) + 1
  return null
}

/** Writes the row of `rowKey`. */
function RowProbe(props: {
  readonly store: IRowSubscribableStore<IListState>
  readonly rowKey: string
  readonly hint: number
  readonly out: IHolder<unknown>
}) {
  props.out.current = useStoreRowByKey(props.store, selectRows, 'id', props.rowKey, props.hint)
  return null
}

/** External list store for the `getState` read path. */
class ExternalList implements IExternalStore<IListState> {
  /** Current state. */
  #state: IListState
  /** Listeners. */
  readonly #listeners = new Set<() => void>()

  /** Creates the store with `rows`. */
  constructor(rows: unknown) {
    this.#state = { rows }
  }

  /** Current state. */
  getState = (): IListState => this.#state

  /** Replaces the state and notifies. */
  setState = (next: IListState | ((current: IListState) => IListState)): void => {
    this.#state = typeof next === 'function' ? next(this.#state) : next
    for (const listener of this.#listeners) listener()
  }

  /** Adds a listener. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }
}

describe('useStoreRowKeys', () => {
  it('keeps the same key array when only a cell changes and updates it on reorder', async () => {
    /** List store. */
    const store = new Store<IListState>({
      rows: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' }
      ]
    })
    /** Latest keys. */
    const out: IHolder<readonly string[]> = {}
    await render(<KeysProbe store={store} out={out} />)
    /** Keys of the first render. */
    const first = out.current
    expect(first).toEqual(['a', 'b'])
    /** Render count before the cell edit. */
    const before = out.renders
    await flush(() =>
      store.set({
        rows: [
          { id: 'a', name: 'A2' },
          { id: 'b', name: 'B' }
        ]
      })
    )
    expect(out.current).toBe(first)
    expect(out.renders).toBe(before)
    await flush(() =>
      store.set({
        rows: [
          { id: 'b', name: 'B' },
          { id: 'a', name: 'A2' }
        ]
      })
    )
    expect(out.current).toEqual(['b', 'a'])
  })

  it('falls back to the index for rows without the key field and to [] for a non-array', async () => {
    /** External list store with primitive rows. */
    const store = new ExternalList(['x', 'y'])
    /** Latest keys. */
    const out: IHolder<readonly string[]> = {}
    await render(<KeysProbe store={store} out={out} />)
    expect(out.current).toEqual(['0', '1'])
    await flush(() => store.setState({ rows: undefined }))
    expect(out.current).toEqual([])
    /** Empty array kept for further non-array values. */
    const empty = out.current
    await flush(() => store.setState({ rows: null }))
    expect(out.current).toBe(empty)
  })

  it('returns the shared empty key array when the rows start as a non-array', async () => {
    /** Store without rows. */
    const store = new Store<IListState>({ rows: 'none' })
    /** Latest keys. */
    const out: IHolder<readonly string[]> = {}
    await render(<KeysProbe store={store} out={out} />)
    expect(out.current).toEqual([])
  })
})

describe('useStoreRowByKey', () => {
  it('reads the row at the hint index, finds a moved row by key, and returns undefined otherwise', async () => {
    /** Row `a`. */
    const rowA: IRow = { id: 'a', name: 'A' }
    /** Row `b`. */
    const rowB: IRow = { id: 'b', name: 'B' }
    /** List store. */
    const store = new Store<IListState>({ rows: [rowA, rowB] })
    /** Latest row. */
    const out: IHolder<unknown> = {}
    await render(<RowProbe store={store} rowKey="a" hint={0} out={out} />)
    expect(out.current).toBe(rowA)
    await flush(() => store.set({ rows: [rowB, rowA] }))
    expect(out.current).toBe(rowA)
    await flush(() => store.set({ rows: [rowB, null, 'loose'] }))
    expect(out.current).toBeUndefined()
    await flush(() => store.set({ rows: 'gone' }))
    expect(out.current).toBeUndefined()
  })
})

/** Inputs of the incremental derive probes. */
type ITotals = { readonly items: readonly number[] }

/** Records each compute call. */
type ICall = {
  readonly prev: number | undefined
  readonly changed: readonly string[]
  readonly ctx?: IScheduledDeriveContext
}

/** Runs `useIncrementalDerive` over `items`. */
function DeriveProbe(props: {
  readonly items: readonly number[]
  readonly compute: (
    inputs: ITotals,
    prev: number | undefined,
    changed: readonly string[],
    ctx?: IScheduledDeriveContext
  ) => number | Promise<number>
  readonly schedule?: IDeriveScheduleConfig
  readonly out: IHolder<number>
}) {
  props.out.current = useIncrementalDerive<ITotals, number>(
    { items: props.items },
    [props.items],
    props.compute,
    props.schedule
  )
  return null
}

/** Sum of `items`. */
function sum(items: readonly number[]): number {
  /** Running total. */
  let total = 0
  for (const item of items) total += item
  return total
}

/** Async compute whose results the test settles one by one. */
class PendingComputes {
  /** Pending results in call order. */
  readonly pending: Deferred<number>[] = []

  /** Starts one compute; it settles when the test resolves it. */
  compute = (): Promise<number> => {
    /** This call's result. */
    const result = new Deferred<number>()
    this.pending.push(result)
    return result.promise
  }
}

/** Promise whose settlement the test controls. */
class Deferred<T> {
  /** Promise handed to the code under test. */
  readonly promise: Promise<T>
  /** Fulfils `promise`. */
  resolve!: (value: T) => void

  /** Creates the pending promise. */
  constructor() {
    this.promise = new Promise<T>((resolve) => {
      this.resolve = resolve
    })
  }
}

/** `requestIdleCallback` stand-in holding callbacks until `releaseAll`. */
class HeldIdleSlots {
  /** Held callbacks. */
  readonly #held: (() => void)[] = []

  /** Holds `callback`. */
  request = (callback: () => void): void => {
    this.#held.push(callback)
  }

  /** Runs every held callback. */
  releaseAll = (): void => {
    for (const callback of this.#held.splice(0)) callback()
  }
}

/** Sums the items and records the call in `calls`. */
function summing(calls: ICall[]) {
  return (
    inputs: ITotals,
    prev: number | undefined,
    changed: readonly string[],
    ctx?: IScheduledDeriveContext
  ): number => {
    calls.push({ prev, changed, ctx })
    return sum(inputs.items)
  }
}

describe('useIncrementalDerive', () => {
  it('computes synchronously with the previous result and changed keys', async () => {
    /** Compute calls. */
    const calls: ICall[] = []
    /** Latest result. */
    const out: IHolder<number> = {}
    /** Stable compute. */
    const compute = summing(calls)
    const root = await render(<DeriveProbe items={[1, 2]} compute={compute} out={out} />)
    expect(out.current).toBe(3)
    await root.rerender(<DeriveProbe items={[1, 2, 3]} compute={compute} out={out} />)
    expect(out.current).toBe(6)
    expect(calls.at(-1)).toMatchObject({ prev: 3, changed: ['items'] })
    expect(calls.at(-1)?.ctx).toBeUndefined()
  })

  it('runs on a transition slot with the chunk context and commits the result', async () => {
    /** Compute calls. */
    const calls: ICall[] = []
    /** Latest result. */
    const out: IHolder<number> = {}
    await render(
      <DeriveProbe
        items={[2, 2]}
        compute={summing(calls)}
        schedule={{ mode: 'transition', chunk: 10 }}
        out={out}
      />
    )
    // The initial value is computed synchronously, the scheduled pass reuses it.
    expect(out.current).toBe(4)
    expect(calls[0].ctx).toBeUndefined()
    await settleSlots()
    expect(out.current).toBe(4)
  })

  it('runs on an idle slot with the default chunk after an input change', async () => {
    /** Compute calls. */
    const calls: ICall[] = []
    /** Latest result. */
    const out: IHolder<number> = {}
    /** Stable compute. */
    const compute = summing(calls)
    /** Idle schedule without chunk size. */
    const schedule: IDeriveScheduleConfig = { mode: 'idle' }
    const root = await render(
      <DeriveProbe items={[1]} compute={compute} schedule={schedule} out={out} />
    )
    await settleSlots()
    await root.rerender(
      <DeriveProbe items={[1, 5]} compute={compute} schedule={schedule} out={out} />
    )
    await settleSlots()
    expect(out.current).toBe(6)
    expect(calls.at(-1)?.ctx).toMatchObject({ chunk: 50, mode: 'idle' })
    expect(calls.at(-1)?.ctx?.signal.aborted).toBe(false)
  })

  it('keeps the previous value while an async compute runs and drops a superseded run', async () => {
    /** Async computes settled by the test. */
    const computes = new PendingComputes()
    /** Latest result. */
    const out: IHolder<number> = {}
    /** Async compute. */
    const compute = computes.compute
    /** Transition schedule. */
    const schedule: IDeriveScheduleConfig = { mode: 'transition' }
    const root = await render(
      <DeriveProbe items={[1]} compute={compute} schedule={schedule} out={out} />
    )
    // The initial async result is not awaited: the value starts undefined.
    expect(out.current).toBeUndefined()
    await settleSlots()
    await root.rerender(<DeriveProbe items={[9]} compute={compute} schedule={schedule} out={out} />)
    await settleSlots()
    await root.rerender(<DeriveProbe items={[7]} compute={compute} schedule={schedule} out={out} />)
    await settleSlots()
    // Resolve the superseded run first: its value never commits.
    await flush(() => computes.pending[1]?.resolve(111))
    expect(out.current).toBeUndefined()
    await flush(() => computes.pending[2]?.resolve(7))
    expect(out.current).toBe(7)
  })

  it('aborts a scheduled run superseded before its slot', async () => {
    /** Idle slots held until the test releases them. */
    const slots = new HeldIdleSlots()
    Object.assign(globalThis, { requestIdleCallback: slots.request })
    /** Compute calls. */
    const calls: ICall[] = []
    /** Latest result. */
    const out: IHolder<number> = {}
    /** Stable compute. */
    const compute = summing(calls)
    /** Idle schedule. */
    const schedule: IDeriveScheduleConfig = { mode: 'idle' }
    const root = await render(
      <DeriveProbe items={[1]} compute={compute} schedule={schedule} out={out} />
    )
    await root.rerender(
      <DeriveProbe items={[1, 1]} compute={compute} schedule={schedule} out={out} />
    )
    await root.rerender(
      <DeriveProbe items={[1, 1, 1]} compute={compute} schedule={schedule} out={out} />
    )
    await flush(() => slots.releaseAll())
    await settleSlots()
    delete (globalThis as { requestIdleCallback?: unknown }).requestIdleCallback
    expect(out.current).toBe(3)
    // Only the initial pass and the last scheduled pass computed.
    expect(calls.map((c) => c.ctx === undefined)).toEqual([true, false])
  })
})
