import { defineStore, type IStoreAction } from '@migaia/part-host'

/** State owned by the Orders fulfillment view with reducer actions. */
export type IOrdersViewState = {
  readonly status: string
  readonly visibleCount: number
  readonly caughtCode: string
  readonly lastAction: string
  readonly search: string
}

/** Initial orders view state showing the first 15 rows across all statuses. */
export const initialOrdersView: IOrdersViewState = {
  status: 'all',
  visibleCount: 15,
  caughtCode: 'none',
  lastAction: 'idle',
  search: ''
}

/** Pure reducer handling filter, search, infinite-scroll expansion, and error-catch feedback. */
export function ordersReducer(state: IOrdersViewState, action: IStoreAction): IOrdersViewState {
  /** Typed optional payload record. */
  const payload = action.payload as Readonly<Record<string, unknown>> | undefined
  if (action.type === 'setStatus') {
    const status = typeof payload?.status === 'string' ? payload.status : 'all'
    return { ...state, status, visibleCount: 15, lastAction: `filter:${status}` }
  }
  if (action.type === 'setSearch') {
    const search = typeof payload?.search === 'string' ? payload.search : ''
    return { ...state, search, visibleCount: 15 }
  }
  if (action.type === 'loadMore') {
    const step =
      typeof payload?.step === 'number' && payload.step > 0 ? Math.floor(payload.step) : 15
    return {
      ...state,
      visibleCount: Math.min(60, state.visibleCount + step),
      lastAction: 'loaded-more'
    }
  }
  if (action.type === 'setCaught') {
    const code = typeof payload?.code === 'string' ? payload.code : 'none'
    return { ...state, caughtCode: code, lastAction: `caught:${code}` }
  }
  if (action.type === 'setLastAction') {
    const lastAction = typeof payload?.action === 'string' ? payload.action : state.lastAction
    return { ...state, lastAction }
  }
  return state
}

/**
 * Built-in reducer-backed store managing Orders filtering, infinite scroll count, and caught error
 * codes.
 */
export default defineStore({
  initial: 'initialOrdersView',
  reducer: 'ordersReducer',
  actions: {
    setStatus: ['status'],
    setSearch: ['search'],
    loadMore: ['step'],
    setCaught: ['code'],
    setLastAction: ['action']
  },
  scope: 'app'
})
