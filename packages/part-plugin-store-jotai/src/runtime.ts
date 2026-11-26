/**
 * Real Jotai store runtime (`plugins/store-jotai/runtime.ts`): Backed directly by `jotai/vanilla`
 * (`createStore` + root `atom<T>(initial)`) with ZERO built-in `Store` class wrapper. Subscribes
 * via `jotaiStore.sub(stateAtom, ...)` + `useSyncExternalStore` with `Object.is` selector equality
 * so unrelated field changes do NOT trigger re-renders. Supports `set`, `applyStatePatch`
 * (`insert`/`move`), reducer `dispatch`, and `IStoreHandle` adaptation for `effects.ts`.
 */
import { useCallback, useSyncExternalStore } from 'react'
import { atom, createStore, type PrimitiveAtom, type Store as JotaiStore } from 'jotai/vanilla'
import { applyStatePatch, type IStatePatchOp } from '@migaia/part-runtime'
import type { IStoreAction, IStoreHandle } from '@migaia/part-runtime'

export type { IStatePatchOp, IStoreAction }

/** Registered error-domain name for the `store-jotai` plugin runtime. */
export const STORE_JOTAI_ERROR_SOURCE = 'part.store.jotai' as const

/** Semantic error codes thrown by `store-jotai`. */
export const StoreJotaiErrorCode = {
  /** `dispatchJotaiStore` was called on a store without a configured reducer. */
  REDUCER_MISSING: 'REDUCER_MISSING',
  /** A dispatched action failed declared action-type or payload-key validation. */
  INVALID_ACTION: 'INVALID_ACTION',
  /** Store codegen encountered a `defineStore({ emit: 'jotai' })` unit without `initial`. */
  INITIAL_MISSING: 'INITIAL_MISSING'
} as const

/** Union of all `store-jotai` error codes. */
export type StoreJotaiErrorCode = keyof typeof StoreJotaiErrorCode

/** Coded error emitted by `store-jotai`. */
export type IJotaiStoreError = Error & {
  readonly source: typeof STORE_JOTAI_ERROR_SOURCE
  readonly code: StoreJotaiErrorCode
}

/** Pure reducer function accepted by `createJotaiPartStore` for action-based updates. */
export type IJotaiReducer<T, A = IStoreAction> = (state: T, action: A) => T

/** Optional configuration passed to `createJotaiPartStore`. */
export type IJotaiPartStoreOptions<T, A = IStoreAction> = {
  /** Optional pure reducer enabling `dispatchJotaiStore`. */
  readonly reducer?: IJotaiReducer<T, A>
  /** Optional action-type to allowed payload key names validated outside production. */
  readonly actions?: Readonly<Record<string, readonly string[]>>
}

/**
 * Public contract of a Jotai-backed part store exposing its underlying `jotaiStore` and root
 * `stateAtom`.
 */
export type IJotaiPartStore<T, A extends IStoreAction = IStoreAction> = {
  /** Native `jotai/vanilla` store created by `createStore()`. */
  readonly jotaiStore: JotaiStore
  /** Native `jotai/vanilla` primitive atom holding the state snapshot. */
  readonly stateAtom: PrimitiveAtom<T>
  get(): T
  getState(): T
  getInitialState(): T
  set(next: T): void
  setState(next: T | ((current: T) => T)): void
  update(change: (current: T) => T): void
  setField(field: string, value: unknown): void
  patch(ops: readonly IStatePatchOp[]): void
  dispatch(action: A): T
  reset(): void
  readonly subscribe: (listener: () => void) => () => void
}

/** Creates a coded `part.store.jotai` error preserving optional `cause`. */
export function createJotaiStoreError(
  code: StoreJotaiErrorCode,
  message: string,
  cause?: unknown
): IJotaiStoreError {
  /** Native Error instance carrying optional cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: STORE_JOTAI_ERROR_SOURCE, code })
}

/** Builds an O(1) allowed-payload-key lookup map from `actions` config in linear time. */
function buildActionKeyMap(
  actions: Readonly<Record<string, readonly string[]>> | undefined
): ReadonlyMap<string, ReadonlySet<string>> | undefined {
  if (actions === undefined) return undefined
  /** Action type to allowed payload key set map. */
  const map = new Map<string, ReadonlySet<string>>()
  for (const [type, keys] of Object.entries(actions)) {
    map.set(type, new Set(keys))
  }
  return map
}

/** Validates dispatched action type and payload keys outside production. */
function validateAction(
  actionKeys: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  action: IStoreAction
): void {
  if (actionKeys === undefined) return
  if (
    (import.meta as { readonly env?: { readonly PROD?: boolean; readonly DEV?: boolean } }).env
      ?.PROD
  )
    return
  /** Allowed payload keys declared for `action.type`. */
  const allowed = actionKeys.get(action.type)
  if (allowed === undefined) {
    throw createJotaiStoreError(
      StoreJotaiErrorCode.INVALID_ACTION,
      `unknown jotai action type "${action.type}"`
    )
  }
  if (action.payload === undefined || action.payload === null || typeof action.payload !== 'object')
    return
  for (const key of Object.keys(action.payload as Record<string, unknown>)) {
    if (!allowed.has(key)) {
      throw createJotaiStoreError(
        StoreJotaiErrorCode.INVALID_ACTION,
        `unexpected payload key "${key}" for jotai action "${action.type}"`
      )
    }
  }
}

/** Named Jotai-backed part store owning a real `jotai/vanilla` `createStore()` and root `atom<T>`. */
class JotaiPartStore<T, A extends IStoreAction = IStoreAction> implements IJotaiPartStore<T, A> {
  /** Underlying `jotai/vanilla` store instance. */
  readonly jotaiStore: JotaiStore
  /** Underlying `jotai/vanilla` primitive atom storing state `T`. */
  readonly stateAtom: PrimitiveAtom<T>
  /** Initial state snapshot restored by `reset()` and SSR server snapshots. */
  readonly #initial: T
  /** Optional pure reducer enabling `dispatch(action)`. */
  readonly #reducer: IJotaiReducer<T, A> | undefined
  /** Optional O(1) allowed payload key map per action type. */
  readonly #actionKeys: ReadonlyMap<string, ReadonlySet<string>> | undefined

  /** Stable subscribe function delegating directly to `jotaiStore.sub(stateAtom, listener)`. */
  readonly subscribe: (listener: () => void) => () => void = (listener) =>
    this.jotaiStore.sub(this.stateAtom, listener)

  /** Creates a Jotai store and root primitive atom initialized with `initial`. */
  constructor(
    initial: T,
    reducer?: IJotaiReducer<T, A>,
    actionKeys?: ReadonlyMap<string, ReadonlySet<string>>
  ) {
    this.jotaiStore = createStore()
    this.stateAtom = atom<T>(initial)
    this.#initial = initial
    this.#reducer = reducer
    this.#actionKeys = actionKeys
  }

  /** Reads the current state snapshot from `jotaiStore`. */
  get(): T {
    return this.jotaiStore.get(this.stateAtom)
  }

  /** Alias of `get()` for external-store interoperability. */
  getState(): T {
    return this.jotaiStore.get(this.stateAtom)
  }

  /** Returns the initial state snapshot captured at store creation. */
  getInitialState(): T {
    return this.#initial
  }

  /** Writes `next` into `stateAtom` when it differs by `Object.is`. */
  set(next: T): void {
    /** Current atom snapshot prior to writing. */
    const current = this.jotaiStore.get(this.stateAtom)
    if (Object.is(next, current)) return
    this.jotaiStore.set(this.stateAtom, next)
  }

  /** Replaces state directly or via updater function. */
  setState(next: T | ((current: T) => T)): void {
    /** Current state snapshot. */
    const current = this.get()
    /** Resolved next snapshot. */
    const resolved = typeof next === 'function' ? (next as (prev: T) => T)(current) : next
    this.set(resolved)
  }

  /** Applies an updater function to the current state. */
  update(change: (current: T) => T): void {
    this.set(change(this.get()))
  }

  /** Sets one top-level field or dot-separated path with structural sharing. */
  setField(field: string, value: unknown): void {
    if (!field.includes('.')) {
      /** Current state snapshot read from Jotai. */
      const current = this.get()
      if (current !== null && typeof current === 'object' && !Array.isArray(current)) {
        /** Record view of current object state. */
        const record = current as Record<string, unknown>
        if (Object.is(record[field], value)) return
        this.set({ ...record, [field]: value } as T)
        return
      }
    }
    this.patch([{ op: 'set', path: field, value }])
  }

  /**
   * Applies transactional structural-sharing patch operations
   * (`set`/`merge`/`remove`/`insert`/`move`).
   */
  patch(ops: readonly IStatePatchOp[]): void {
    if (ops.length === 0) return
    this.set(applyStatePatch(this.get(), ops))
  }

  /**
   * Dispatches an action through the configured reducer, commits to `stateAtom`, and returns next
   * state.
   */
  dispatch(action: A): T {
    if (this.#reducer === undefined) {
      throw createJotaiStoreError(
        StoreJotaiErrorCode.REDUCER_MISSING,
        `dispatch called on jotai store with no reducer for action "${action.type}"`
      )
    }
    validateAction(this.#actionKeys, action)
    /** Current state snapshot passed into the reducer. */
    const current = this.get()
    /** Next state returned by the pure reducer. */
    const next = this.#reducer(current, action)
    this.set(next)
    return next
  }

  /** Restores `stateAtom` back to the initial snapshot. */
  reset(): void {
    this.set(this.#initial)
  }
}

/**
 * Creates a native Jotai-backed part store holding a real `jotai/vanilla` `createStore()` and root
 * `atom<T>`.
 */
export function createJotaiPartStore<T, A extends IStoreAction = IStoreAction>(
  initial: T,
  options?: IJotaiPartStoreOptions<T, A> | IJotaiReducer<T, A>
): IJotaiPartStore<T, A> {
  /** Resolved optional reducer function. */
  const reducer = typeof options === 'function' ? options : options?.reducer
  /** Resolved optional action payload schema map. */
  const actionKeys = typeof options === 'function' ? undefined : buildActionKeyMap(options?.actions)
  return new JotaiPartStore<T, A>(initial, reducer, actionKeys)
}

/**
 * Subscribes via `jotaiStore.sub(stateAtom, ...)` and notifies `onChange` only when
 * `selector(state)` changes by `Object.is`.
 */
export function subscribeJotaiSelector<T, R>(
  store: IJotaiPartStore<T>,
  selector: (state: T) => R,
  onChange: () => void
): () => void {
  /** Last observed selected slice value for `Object.is` gating. */
  let prev = selector(store.jotaiStore.get(store.stateAtom))
  return store.jotaiStore.sub(store.stateAtom, () => {
    /** Next selected slice value computed after atom update. */
    const next = selector(store.jotaiStore.get(store.stateAtom))
    if (Object.is(prev, next)) return
    prev = next
    onChange()
  })
}

/**
 * Subscribes a React component to a selected slice of `store` via `jotaiStore.sub` +
 * `useSyncExternalStore`.
 */
export function useJotaiPartStore<T, R>(store: IJotaiPartStore<T>, selector: (state: T) => R): R {
  /** Stable selector-gated subscribe callback backed by `jotaiStore.sub(stateAtom, ...)`. */
  const subscribe = useCallback(
    (onStoreChange: () => void) => subscribeJotaiSelector(store, selector, onStoreChange),
    [store, selector]
  )
  return useSyncExternalStore(
    subscribe,
    () => selector(store.jotaiStore.get(store.stateAtom)),
    () => selector(store.getInitialState())
  )
}

/** Updates one top-level field or dot-separated path directly on a Jotai part store. */
export function setJotaiField<T>(store: IJotaiPartStore<T>, field: string, value: unknown): void {
  store.setField(field, value)
}

/** Applies transactional structural-sharing patch operations directly on a Jotai part store. */
export function patchJotaiStore<T>(store: IJotaiPartStore<T>, ops: readonly IStatePatchOp[]): void {
  store.patch(ops)
}

/** Dispatches a reducer action directly on a reducer-configured Jotai part store. */
export function dispatchJotaiStore<T, A extends IStoreAction = IStoreAction>(
  store: IJotaiPartStore<T, A>,
  action: A
): T {
  return store.dispatch(action)
}

/** Named `IStoreHandle` adapter exposing effect-safe operations backed by a Jotai part store. */
class JotaiEffectHandle<T> implements IStoreHandle<T> {
  /** Underlying Jotai part store instance. */
  readonly #store: IJotaiPartStore<T>

  /** Binds this effect handle to `store`. */
  constructor(store: IJotaiPartStore<T>) {
    this.#store = store
  }

  /** Reads the current state synchronously from Jotai. */
  get(): T {
    return this.#store.get()
  }

  /** Replaces the state snapshot in Jotai. */
  set(next: T): void {
    this.#store.set(next)
  }

  /** Applies an updater function to the current Jotai state. */
  update(change: (current: T) => T): void {
    this.#store.update(change)
  }

  /** Sets one field or dot-path on the Jotai state. */
  setField(field: string, value: unknown): void {
    this.#store.setField(field, value)
  }

  /** Applies structural-sharing patch operations to the Jotai state. */
  patch(ops: readonly IStatePatchOp[]): void {
    this.#store.patch(ops)
  }

  /** Dispatches a reducer action on the Jotai store. */
  dispatch(action: IStoreAction): void {
    this.#store.dispatch(action)
  }
}

/** Adapts a Jotai part store into an `IStoreHandle` for `effects.ts`. */
export function toJotaiEffectHandle<T>(store: IJotaiPartStore<T>): IStoreHandle<T> {
  return new JotaiEffectHandle<T>(store)
}
