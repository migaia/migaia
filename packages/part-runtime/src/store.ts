/**
 * Core state runtime: built-in `Store` (with reducer `dispatch` + dev payload checks),
 * structural-sharing `applyStatePatch`, and direct external `source` store helpers.
 */
import type { IStoreHandle } from './types.ts'
import { CoreErrorCode, createCoreError, reportError } from './error-code.ts'
import { applyStatePatch, type IStatePatchOp } from './patch.ts'
import { coreErrorText } from './text.ts'

export { applyStatePatch, type IStatePatchOp }

/** Persistence target of a built-in store with optional version migration. */
export type IPersist<S = unknown> = {
  readonly storage: 'local' | 'session'
  readonly key: string
  readonly version: number
  /** Optional migration transforming an older stored snapshot into the current schema version. */
  readonly migrate?: (persisted: unknown, fromVersion: number) => S
}

/** Action dispatched to a reducer-backed store. */
export type IStoreAction<P = unknown> = {
  readonly type: string
  readonly payload?: P
}

/** Pure state transition function `(state, action) => nextState`. */
export type IStoreReducer<S> = (state: S, action: IStoreAction) => S

/** Extended constructor options for a built-in `Store`. */
export type IStoreOptions<S> = {
  readonly persist?: IPersist<S>
  readonly reducer?: IStoreReducer<S>
  /** Allowed payload keys per action type, validated in dev mode on `dispatch`. */
  readonly actions?: Readonly<Record<string, readonly string[]>>
}

/**
 * Minimal contract required by an external `source` store (bound directly without a `Store`
 * wrapper).
 */
export type IExternalStore<S> = {
  getState(): S
  setState(next: S | ((current: S) => S)): void
  subscribe(listener: () => void): () => void
}

/** Storage area of a persistence target; undefined outside the browser. */
function storageArea<S>(persist: IPersist<S>): Storage | undefined {
  if (typeof window === 'undefined') return undefined
  return persist.storage === 'local' ? window.localStorage : window.sessionStorage
}

/**
 * Restores persisted state when version matches, migrates when `migrate` is provided, or reports
 * `STATE_PERSIST_INVALID` via the runtime error hook and falls back to `initial`.
 */
function restore<S>(initial: S, persist: IPersist<S> | undefined): S {
  if (!persist) return initial
  /** Raw serialized string fetched from Web Storage. */
  let raw: string | null | undefined
  try {
    raw = storageArea(persist)?.getItem(persist.key)
  } catch (error) {
    reportError(
      createCoreError(
        CoreErrorCode.STATE_PERSIST_INVALID,
        coreErrorText.persistInvalid(persist.key),
        error
      )
    )
    return initial
  }
  if (!raw) return initial
  try {
    /** Parsed persisted wrapper object `{ v, s }`. */
    const saved = JSON.parse(raw) as unknown
    if (
      saved === null ||
      typeof saved !== 'object' ||
      !('v' in saved) ||
      typeof (saved as { v: unknown }).v !== 'number' ||
      !('s' in saved)
    ) {
      reportError(
        createCoreError(
          CoreErrorCode.STATE_PERSIST_INVALID,
          coreErrorText.persistInvalid(persist.key)
        )
      )
      return initial
    }
    /** Typed persisted envelope. */
    const envelope = saved as { readonly v: number; readonly s: S }
    if (envelope.v === persist.version) return envelope.s
    if (persist.migrate !== undefined) {
      /** Migrated state produced by the user-configured version migration function. */
      const migrated = persist.migrate(envelope.s, envelope.v)
      save(persist, migrated)
      return migrated
    }
    reportError(
      createCoreError(
        CoreErrorCode.STATE_PERSIST_INVALID,
        coreErrorText.persistInvalid(persist.key)
      )
    )
    return initial
  } catch (error) {
    reportError(
      createCoreError(
        CoreErrorCode.STATE_PERSIST_INVALID,
        coreErrorText.persistInvalid(persist.key),
        error
      )
    )
    return initial
  }
}

/** Writes a versioned value to Web Storage; reports write errors while keeping in-memory state. */
function save<S>(persist: IPersist<S>, state: unknown): void {
  try {
    storageArea(persist)?.setItem(persist.key, JSON.stringify({ v: persist.version, s: state }))
  } catch (error) {
    reportError(
      createCoreError(
        CoreErrorCode.STATE_PERSIST_WRITE_FAILED,
        coreErrorText.persistWriteFailed(persist.key),
        error
      )
    )
  }
}

/** Returns true when `arg` is a legacy `IPersist` descriptor rather than `IStoreOptions`. */
function isPersistArg<S>(arg: IPersist<S> | IStoreOptions<S> | undefined): arg is IPersist<S> {
  return arg !== undefined && 'storage' in arg && 'key' in arg
}

/** Builds an O(1) allowed-key lookup map per action type from `actions` config. */
function buildActionKeyMap(
  actions: Readonly<Record<string, readonly string[]>> | undefined
): ReadonlyMap<string, ReadonlySet<string>> | undefined {
  if (actions === undefined) return undefined
  /** Action type -> Set of allowed payload property names. */
  const map = new Map<string, ReadonlySet<string>>()
  for (const [type, keys] of Object.entries(actions)) {
    map.set(type, new Set(keys))
  }
  return map
}

/** Validates dispatched action type and payload keys in dev mode (throws coded error on mismatch). */
function validateDevAction(
  actionMap: ReadonlyMap<string, ReadonlySet<string>> | undefined,
  action: IStoreAction
): void {
  if (actionMap === undefined) return
  /** Build-time Vite environment metadata when available. */
  const env = (import.meta as { readonly env?: { readonly PROD?: boolean } }).env
  if (env?.PROD) return
  /** Allowed payload keys declared for `action.type`. */
  const allowed = actionMap.get(action.type)
  if (allowed === undefined) {
    throw createCoreError(
      CoreErrorCode.STORE_DISPATCH_INVALID,
      coreErrorText.storeDispatchInvalid(`unknown action type "${action.type}"`)
    )
  }
  if (action.payload === undefined || action.payload === null || typeof action.payload !== 'object')
    return
  for (const key of Object.keys(action.payload as Record<string, unknown>)) {
    if (!allowed.has(key)) {
      throw createCoreError(
        CoreErrorCode.STORE_DISPATCH_INVALID,
        coreErrorText.storeDispatchInvalid(
          `unexpected payload key "${key}" for action "${action.type}"`
        )
      )
    }
  }
}

/** Built-in store holding state, optional persistence, patch, reducer `dispatch`, and subscribers. */
export class Store<S> implements IStoreHandle<S> {
  /** Current authoritative state snapshot. */
  #state: S
  /** Initial state snapshot used by `reset`. */
  readonly #initial: S
  /** Optional persistence descriptor for localStorage or sessionStorage. */
  readonly #persist: IPersist<S> | undefined
  /** Optional pure reducer function for `dispatch`. */
  readonly #reducer: IStoreReducer<S> | undefined
  /** Optional O(1) map of allowed payload keys per action type for dev validation. */
  readonly #actionKeys: ReadonlyMap<string, ReadonlySet<string>> | undefined
  /** Active subscriber callbacks notified synchronously after state changes. */
  readonly #listeners = new Set<() => void>()
  /**
   * Nesting depth of active `beginBatch()` transaction scopes (`> 0` suppresses intermediate
   * notifies).
   */
  #batchDepth = 0
  /** Whether state changed at least once while inside a batched transaction scope. */
  #dirtyInBatch = false
  /** Baseline state snapshot captured when the outermost batch began. */
  #batchInitial: S | undefined

  /** Creates a built-in store with optional persistence, reducer, and action payload schema. */
  constructor(initial: S, persistOrOptions?: IPersist<S> | IStoreOptions<S>) {
    this.#initial = initial
    if (isPersistArg(persistOrOptions)) {
      this.#persist = persistOrOptions
      this.#reducer = undefined
      this.#actionKeys = undefined
    } else {
      this.#persist = persistOrOptions?.persist
      this.#reducer = persistOrOptions?.reducer
      this.#actionKeys = buildActionKeyMap(persistOrOptions?.actions)
    }
    this.#state = restore(initial, this.#persist)
  }

  /** Returns the current state snapshot. */
  get(): S {
    return this.#state
  }

  /** Starts a batched transaction scope, returning the current snapshot for rollback. */
  beginBatch(): S {
    if (this.#batchDepth === 0) {
      this.#batchInitial = this.#state
      this.#dirtyInBatch = false
    }
    this.#batchDepth += 1
    return this.#state
  }

  /** Commits the active transaction scope, emitting EXACTLY ONE notification if state changed. */
  commitBatch(): void {
    if (this.#batchDepth === 0) return
    this.#batchDepth -= 1
    if (this.#batchDepth > 0) return
    /** True when the final committed state differs from the pre-batch baseline. */
    const changed = this.#dirtyInBatch && !Object.is(this.#state, this.#batchInitial)
    this.#dirtyInBatch = false
    this.#batchInitial = undefined
    if (!changed) return
    if (this.#persist) save(this.#persist, this.#state)
    for (const listener of this.#listeners) listener()
  }

  /** Rolls back state to `snapshot` without emitting any notifications for aborted mutations. */
  rollbackBatch(snapshot: S): void {
    this.#state = snapshot
    if (this.#batchDepth > 0) this.#batchDepth -= 1
    if (this.#batchDepth === 0) {
      this.#dirtyInBatch = false
      this.#batchInitial = undefined
    }
  }

  /** Replaces state, persists when configured, and notifies subscribers when the value changed. */
  set(next: S): void {
    if (Object.is(next, this.#state)) return
    this.#state = next
    if (this.#batchDepth > 0) {
      this.#dirtyInBatch = true
      return
    }
    if (this.#persist) save(this.#persist, next)
    for (const listener of this.#listeners) listener()
  }

  /** Applies an updater function to the current state. */
  update(change: (current: S) => S): void {
    this.set(change(this.#state))
  }

  /** Sets one top-level field on an object state (used by event-chain `set` steps). */
  setField(field: string, value: unknown): void {
    this.set({ ...(this.#state as object), [field]: value } as S)
  }

  /** Applies transactional structural-sharing patch operations to the current state. */
  patch(ops: readonly IStatePatchOp[]): void {
    this.set(applyStatePatch(this.#state, ops))
  }

  /** Dispatches a reducer action, validating payload keys in dev, and emits state updates. */
  dispatch(action: IStoreAction): void {
    if (this.#reducer === undefined) {
      throw createCoreError(
        CoreErrorCode.STORE_DISPATCH_INVALID,
        coreErrorText.storeDispatchInvalid(`no reducer registered for action "${action.type}"`)
      )
    }
    validateDevAction(this.#actionKeys, action)
    this.set(this.#reducer(this.#state, action))
  }

  /** Resets the store back to its initial state. */
  reset(): void {
    this.set(this.#initial)
  }

  /** Subscribes a listener and returns an unsubscribe function. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}

/** Sets one top-level field directly on an external `source` store without wrapping it in `Store`. */
export function setExternalField<S>(store: IExternalStore<S>, field: string, value: unknown): void {
  /** Current external state snapshot. */
  const current = store.getState()
  store.setState({ ...(current as object), [field]: value } as S)
}

/** Applies structural-sharing patch operations directly on an external `source` store. */
export function patchExternalStore<S>(
  store: IExternalStore<S>,
  ops: readonly IStatePatchOp[]
): void {
  store.setState(applyStatePatch(store.getState(), ops))
}

/**
 * Builds a lightweight `IStoreHandle` forwarding effect calls directly to an external `source`
 * store without creating a `Store` instance.
 */
export function createExternalStoreHandle<S>(store: IExternalStore<S>): IStoreHandle<S> {
  return {
    get: () => store.getState(),
    set: (next: S) => store.setState(next),
    update: (change: (current: S) => S) => store.setState(change(store.getState())),
    setField: (field: string, value: unknown) => setExternalField(store, field, value),
    patch: (ops: readonly IStatePatchOp[]) => patchExternalStore(store, ops)
  }
}
