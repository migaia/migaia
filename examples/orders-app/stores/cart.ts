import type { IExternalStore } from '@migaia/part-runtime'
import { defineStore } from '@migaia/part-host'

/** One line item inside the plain external cart store. */
export type ICartItem = {
  readonly sku: string
  readonly title: string
  readonly price: number
  readonly qty: number
}

/** State snapshot held by the external `cartSource` store. */
export type ICartState = {
  readonly items: readonly ICartItem[]
  readonly itemCount: number
  readonly total: number
  readonly summary: string
}

/** Plain external store bound directly via `source` (D8: zero `Store` wrapper). */
class ExternalCartStore implements IExternalStore<ICartState> {
  /** Current cart state snapshot. */
  #state: ICartState = {
    items: [],
    itemCount: 0,
    total: 0,
    summary: '0 items ($0)'
  }
  /** Active subscribers notified synchronously when cart state changes. */
  readonly #listeners = new Set<() => void>()

  /** Returns the current cart state snapshot. */
  getState = (): ICartState => this.#state

  /** Replaces or updates the cart state snapshot and notifies subscribers. */
  setState = (next: ICartState | ((current: ICartState) => ICartState)): void => {
    /** Resolved next state snapshot. */
    const resolved = typeof next === 'function' ? next(this.#state) : next
    if (Object.is(resolved, this.#state)) return
    this.#state = resolved
    for (const listener of this.#listeners) listener()
  }

  /** Registers a state listener and returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}

/** External cart store declared with `source` (no `Store` wrapper). */
export default defineStore({
  title: { zh: '购物车', en: 'Shopping Cart' },
  description: {
    zh: '保存当前购物车商品条目、数量与合计金额的外部状态。',
    en: 'External store holding shopping cart items, item count, and total amount.'
  },
  source: 'cartSource',
  scope: 'app'
})

/** Plain external store object exposing `{ getState, setState, subscribe }`. */
export const cartSource: IExternalStore<ICartState> = new ExternalCartStore()
