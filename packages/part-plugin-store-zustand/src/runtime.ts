/**
 * Real Zustand store runtime (`plugins/store-zustand/runtime.ts`): Backed directly by
 * `zustand/vanilla` (`createStore`) and `zustand` (`useStore`) with ZERO built-in `Store` class
 * wrapper. Supports field updates, structural-sharing `applyStatePatch`
 * (`set`/`merge`/`remove`/`insert`/`move`), reducer `dispatch`, selective subscription, and
 * `IStoreHandle` adaptation for `effects.ts`.
 */
import { useStore } from 'zustand'
import { createStore, type StoreApi } from 'zustand/vanilla'
import { applyStatePatch, type IStatePatchOp } from '@migaia/part-runtime'
import type { IStoreAction, IStoreHandle } from '@migaia/part-runtime'

export type { IStatePatchOp, IStoreAction }

/** Registered error-domain name for the `store-zustand` plugin runtime. */
export const STORE_ZUSTAND_ERROR_SOURCE = 'part.store.zustand' as const

/** Semantic error codes thrown by `store-zustand`. */
export const StoreZustandErrorCode = {
  /** `dispatchZustandStore` was called on a store without a configured reducer. */
  REDUCER_MISSING: 'REDUCER_MISSING',
  /** A dispatched action failed declared action-type or payload-key validation. */
  INVALID_ACTION: 'INVALID_ACTION',
  /** Store codegen encountered a `defineStore({ emit: 'zustand' })` unit without `initial`. */
  INITIAL_MISSING: 'INITIAL_MISSING'
} as const

/** Union of all `store-zustand` error codes. */
export type StoreZustandErrorCode = keyof typeof StoreZustandErrorCode

/** Coded error emitted by `store-zustand`. */
export type IZustandStoreError = Error & {
  readonly source: typeof STORE_ZUSTAND_ERROR_SOURCE
  readonly code: StoreZustandErrorCode
}

/** Pure reducer function accepted by `createZustandPartStore` for action-based updates. */
export type IZustandReducer<T, A = IStoreAction> = (state: T, action: A) => T

/** Optional configuration passed to `createZustandPartStore`. */
export type IZustandPartStoreOptions<T, A = IStoreAction> = {
  /** Optional pure reducer enabling `dispatchZustandStore`. */
  readonly reducer?: IZustandReducer<T, A>
  /** Optional action-type to allowed payload key names validated outside production. */
  readonly actions?: Readonly<Record<string, readonly string[]>>
}

/** Native Zustand vanilla store handle returned by `createZustandPartStore`. */
export type IZustandPartStore<T> = StoreApi<T>

/** Per-store reducer and dev-validation metadata stored out-of-band in a `WeakMap`. */
type IZustandStoreMeta<T, A = IStoreAction> = {
  /** Optional pure reducer registered when creating the store. */
  readonly reducer?: IZustandReducer<T, A>
  /** Optional O(1) lookup of allowed payload property names per action type. */
  readonly actionKeys?: ReadonlyMap<string, ReadonlySet<string>>
}

/**
 * WeakMap attaching optional reducer/action metadata to raw Zustand `StoreApi` instances without
 * wrapping them.
 */
const STORE_META = new WeakMap<StoreApi<any>, IZustandStoreMeta<any, any>>()

/** Creates a coded `part.store.zustand` error preserving optional `cause`. */
export function createZustandStoreError(
  code: StoreZustandErrorCode,
  message: string,
  cause?: unknown
): IZustandStoreError {
  /** Native Error instance carrying optional cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: STORE_ZUSTAND_ERROR_SOURCE, code })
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
  /** Build-time Vite environment metadata when available. */
  const env = (import.meta as { readonly env?: { readonly PROD?: boolean } }).env
  if (env?.PROD) return
  /** Allowed payload keys declared for `action.type`. */
  const allowed = actionKeys.get(action.type)
  if (allowed === undefined) {
    throw createZustandStoreError(
      StoreZustandErrorCode.INVALID_ACTION,
      `unknown zustand action type "${action.type}"`
    )
  }
  if (action.payload === undefined || action.payload === null || typeof action.payload !== 'object')
    return
  for (const key of Object.keys(action.payload as Record<string, unknown>)) {
    if (!allowed.has(key)) {
      throw createZustandStoreError(
        StoreZustandErrorCode.INVALID_ACTION,
        `unexpected payload key "${key}" for zustand action "${action.type}"`
      )
    }
  }
}

/**
 * Creates a native `zustand/vanilla` store initialized with `initial` and optional reducer
 * metadata.
 */
export function createZustandPartStore<T, A extends IStoreAction = IStoreAction>(
  initial: T,
  options?: IZustandPartStoreOptions<T, A> | IZustandReducer<T, A>
): IZustandPartStore<T> {
  /** Native Zustand vanilla store instance owning `initial`. */
  const store = createStore<T>(() => initial)
  /** Resolved optional reducer function. */
  const reducer = typeof options === 'function' ? options : options?.reducer
  /** Resolved optional action payload schema map. */
  const actionKeys = typeof options === 'function' ? undefined : buildActionKeyMap(options?.actions)
  if (reducer !== undefined || actionKeys !== undefined) {
    STORE_META.set(store, { reducer, actionKeys })
  }
  return store
}

/** Subscribes a React component to a selected slice of `store` via native `zustand` `useStore`. */
export function useZustandPartStore<T, R>(
  store: IZustandPartStore<T>,
  selector: (state: T) => R
): R {
  return useStore(store, selector)
}

/**
 * Updates one top-level field or dot-separated path directly on a Zustand store with structural
 * sharing.
 */
export function setZustandField<T>(
  store: IZustandPartStore<T>,
  field: string,
  value: unknown
): void {
  if (!field.includes('.')) {
    /** Current state snapshot read synchronously from Zustand. */
    const current = store.getState()
    if (current !== null && typeof current === 'object' && !Array.isArray(current)) {
      /** Record view of current object state. */
      const record = current as Record<string, unknown>
      if (Object.is(record[field], value)) return
      store.setState({ ...record, [field]: value } as T, true)
      return
    }
  }
  patchZustandStore(store, [{ op: 'set', path: field, value }])
}

/**
 * Applies transactional structural-sharing patch operations
 * (`set`/`merge`/`remove`/`insert`/`move`) on `store`.
 */
export function patchZustandStore<T>(
  store: IZustandPartStore<T>,
  ops: readonly IStatePatchOp[]
): void {
  if (ops.length === 0) return
  /** Current authoritative state snapshot before patching. */
  const current = store.getState()
  /** Next state produced by the core structural-sharing patch engine. */
  const next = applyStatePatch(current, ops)
  if (!Object.is(next, current)) {
    store.setState(next, true)
  }
}

/**
 * Dispatches a reducer action on a reducer-configured Zustand store and returns the resulting
 * state.
 */
export function dispatchZustandStore<T, A extends IStoreAction = IStoreAction>(
  store: IZustandPartStore<T>,
  action: A
): T {
  /** Metadata record storing the store's reducer and optional action schema. */
  const meta = STORE_META.get(store) as IZustandStoreMeta<T, A> | undefined
  if (meta?.reducer === undefined) {
    throw createZustandStoreError(
      StoreZustandErrorCode.REDUCER_MISSING,
      `dispatch called on zustand store with no reducer for action "${action.type}"`
    )
  }
  validateAction(meta.actionKeys, action)
  /** Current state snapshot passed into the reducer. */
  const current = store.getState()
  /** Next state returned by the pure reducer. */
  const next = meta.reducer(current, action)
  if (!Object.is(next, current)) {
    store.setState(next, true)
  }
  return next
}

/** Subscribes to `store` and invokes `onChange` only when `selector(state)` changes by `Object.is`. */
export function subscribeZustandSelector<T, R>(
  store: IZustandPartStore<T>,
  selector: (state: T) => R,
  onChange: (next: R, prev: R) => void
): () => void {
  /** Last observed slice value for `Object.is` change gating. */
  let prev = selector(store.getState())
  return store.subscribe((state) => {
    /** Newly selected slice value after store mutation. */
    const next = selector(state)
    if (Object.is(prev, next)) return
    /** Previous slice value captured before advancing `prev`. */
    const prior = prev
    prev = next
    onChange(next, prior)
  })
}

/**
 * Named `IStoreHandle` adapter exposing effect-safe operations backed directly by a Zustand
 * `StoreApi`.
 */
class ZustandEffectHandle<T> implements IStoreHandle<T> {
  /** Underlying native Zustand vanilla store instance. */
  readonly #store: IZustandPartStore<T>

  /** Binds this effect handle to `store`. */
  constructor(store: IZustandPartStore<T>) {
    this.#store = store
  }

  /** Reads the current Zustand state synchronously. */
  get(): T {
    return this.#store.getState()
  }

  /** Replaces the full Zustand state snapshot (`replace: true`). */
  set(next: T): void {
    this.#store.setState(next, true)
  }

  /** Applies an updater function to the current state and replaces it. */
  update(change: (current: T) => T): void {
    this.#store.setState(change(this.#store.getState()), true)
  }

  /** Sets one field or dot-path on the Zustand state. */
  setField(field: string, value: unknown): void {
    setZustandField(this.#store, field, value)
  }

  /** Applies structural-sharing patch operations to the Zustand state. */
  patch(ops: readonly IStatePatchOp[]): void {
    patchZustandStore(this.#store, ops)
  }

  /** Dispatches a reducer action on the Zustand store. */
  dispatch(action: IStoreAction): void {
    dispatchZustandStore(this.#store, action)
  }
}

/** Adapts a native Zustand store into an `IStoreHandle` for `effects.ts`. */
export function toZustandEffectHandle<T>(store: IZustandPartStore<T>): IStoreHandle<T> {
  return new ZustandEffectHandle<T>(store)
}
