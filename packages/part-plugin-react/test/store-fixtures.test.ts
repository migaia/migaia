/**
 * Package test fixtures moved out of `examples/orders-app` (`counter-reducer`, `queue-list`,
 * `ctx-demo`): proves reducer actions, list `insert`/`move` structural sharing, and multi-field
 * store snapshots stay covered without shipping test fixtures inside the Demo project.
 */
import { describe, expect, it } from 'vitest'
import { Store, type IStoreAction } from '@migaia/part-runtime'

/** Reducer counter state fixture. */
type ICounterReducerState = {
  readonly count: number
  readonly countText: string
  readonly lastAction: string
}

/** Pure reducer handling `inc`, `dec`, and `reset` actions. */
function counterReducer(state: ICounterReducerState, action: IStoreAction): ICounterReducerState {
  const payload = action.payload as { readonly by?: number } | undefined
  const step = typeof payload?.by === 'number' ? payload.by : 1
  if (action.type === 'inc') {
    const next = state.count + step
    return { count: next, countText: String(next), lastAction: `inc(+${step})` }
  }
  if (action.type === 'dec') {
    const next = state.count - step
    return { count: next, countText: String(next), lastAction: `dec(-${step})` }
  }
  if (action.type === 'reset') {
    return { count: 0, countText: '0', lastAction: 'reset' }
  }
  return state
}

/** Queue list item fixture. */
type IQueueItem = {
  readonly id: string
  readonly label: string
}

/** Queue list state fixture. */
type IQueueListState = {
  readonly items: readonly IQueueItem[]
  readonly seq: number
}

describe('Moved store fixtures (counter-reducer, queue-list, ctx-demo)', () => {
  it('dispatches inc/dec/reset through counter-reducer store', () => {
    const store = new Store<ICounterReducerState>(
      { count: 0, countText: '0', lastAction: 'init' },
      { reducer: counterReducer }
    )
    store.dispatch({ type: 'inc', payload: { by: 3 } })
    expect(store.get()).toEqual({ count: 3, countText: '3', lastAction: 'inc(+3)' })
    store.dispatch({ type: 'dec', payload: { by: 1 } })
    expect(store.get()).toEqual({ count: 2, countText: '2', lastAction: 'dec(-1)' })
    store.dispatch({ type: 'reset' })
    expect(store.get()).toEqual({ count: 0, countText: '0', lastAction: 'reset' })
  })

  it('applies insert and move patch ops on queue-list store', () => {
    const store = new Store<IQueueListState>({
      items: [
        { id: 'q-1', label: 'Validate invoice' },
        { id: 'q-2', label: 'Reserve stock' },
        { id: 'q-3', label: 'Dispatch parcel' }
      ],
      seq: 4
    })
    store.patch([
      { op: 'insert', path: 'items', index: 1, value: { id: 'q-4', label: 'Notify buyer' } },
      { op: 'set', path: 'seq', value: 5 }
    ])
    expect(store.get().items.map((item) => item.id)).toEqual(['q-1', 'q-4', 'q-2', 'q-3'])
    store.patch([{ op: 'move', path: 'items', fromIndex: 3, toIndex: 0 }])
    expect(store.get().items.map((item) => item.id)).toEqual(['q-3', 'q-1', 'q-4', 'q-2'])
  })

  it('updates independent context fields without clobbering sibling keys', () => {
    const store = new Store({
      currency: 'USD',
      locale: 'en-US',
      theme: 'light',
      density: 'compact',
      lookupQuery: 'alpha'
    })
    store.setField('locale', 'zh-CN')
    expect(store.get().currency).toBe('USD')
    expect(store.get().locale).toBe('zh-CN')
    store.setField('lookupQuery', 'beta')
    expect(store.get().lookupQuery).toBe('beta')
  })
})
