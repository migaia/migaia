import { defineStore, type IStoreAction } from '@migaia/part-host'

/** State shape owned by the Wave 3 reducer counter store (State R3). */
export type ICounterReducerState = {
  readonly count: number
  readonly countText: string
  readonly lastAction: string
}

/** Initial state for the reducer-backed counter store. */
export const initialCounter: ICounterReducerState = {
  count: 0,
  countText: '0',
  lastAction: 'init'
}

/** Pure reducer handling `inc`, `dec`, and `reset` actions with optional numeric `by` payload. */
export function counterReducer(
  state: ICounterReducerState,
  action: IStoreAction
): ICounterReducerState {
  /** Optional structured payload carrying the step increment `by`. */
  const payload = action.payload as { readonly by?: number } | undefined
  /** Step delta defaulting to `1`. */
  const step = typeof payload?.by === 'number' ? payload.by : 1
  if (action.type === 'inc') {
    /** Next incremented count value. */
    const next = state.count + step
    return { count: next, countText: String(next), lastAction: `inc(+${step})` }
  }
  if (action.type === 'dec') {
    /** Next decremented count value. */
    const next = state.count - step
    return { count: next, countText: String(next), lastAction: `dec(-${step})` }
  }
  if (action.type === 'reset') {
    return { count: 0, countText: '0', lastAction: 'reset' }
  }
  return state
}

/** Reducer-backed store demonstrating State R3 `dispatch` and payload key contracts. */
export default defineStore({
  initial: 'initialCounter',
  reducer: 'counterReducer',
  actions: {
    inc: ['by'],
    dec: ['by'],
    reset: []
  },
  scope: 'app'
})
