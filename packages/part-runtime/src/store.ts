/**
 * Reactive store primitive with pluggable external store engine (`IStoreEngine`), scope reset,
 * versioned persistence (`local`/`session`), and structural-sharing `patch`.
 */

import { immutableSnapshot, isPlainObject } from '@migaia/utils/object'

/** Persistence configuration for a generated store. */
export type IStorePersistOptions = {
  readonly key: string
  readonly storage: 'local' | 'session'
  readonly version: number
}

/** External store engine adapter (Zustand, Jotai, Redux, or custom reactive backend). */
export type IStoreEngine<S> = {
  get(): S
  set(next: S): void
  subscribe(listener: () => void): () => void
}

/** Built-in interchangeable store engine names supported in metadata. */
export type IStoreEngineKind = 'builtin' | 'zustand' | 'jotai'

/** Minimal `zustand/vanilla` store handle shape (`StoreApi<S>`). */
export type IZustandStoreLike<S> = {
  getState(): S
  setState(partial: S | ((state: S) => S), replace?: boolean): void
  subscribe(listener: (state: S, prevState: S) => void): () => void
}

/** Minimal `zustand/vanilla` `createStore` factory signature. */
export type IZustandCreateStore = <S>(
  initializer: (set: (partial: S | ((state: S) => S), replace?: boolean) => void, get: () => S) => S
) => IZustandStoreLike<S>

/** Minimal Jotai primitive atom descriptor shape. */
export type IJotaiAtomLike<S> = {
  readonly init?: S
}

/** Minimal Jotai store handle shape (`createStore()` return value). */
export type IJotaiStoreLike = {
  get<T>(atom: IJotaiAtomLike<T>): T
  set<T>(atom: IJotaiAtomLike<T>, value: T): void
  sub<T>(atom: IJotaiAtomLike<T>, listener: () => void): () => void
}

/** Minimal Jotai factory pair (`atom` + `createStore`). */
export type IJotaiFactory = {
  readonly atom: <T>(initialValue: T) => IJotaiAtomLike<T>
  readonly createStore: () => IJotaiStoreLike
}

/** Spec-compliant vanilla Zustand store used when no external `zustand/vanilla` factory is passed. */
class ZustandVanillaStore<S> implements IZustandStoreLike<S> {
  /** Current state snapshot. */
  #state: S
  /** Active Zustand-style listeners receiving `(state, prevState)`. */
  readonly #listeners = new Set<(state: S, prevState: S) => void>()

  /** Creates a vanilla Zustand store with an initial snapshot. */
  constructor(initial: S) {
    this.#state = initial
  }

  /** Returns the current state snapshot. */
  getState(): S {
    return this.#state
  }

  /** Replaces or merges the next state and notifies listeners on `Object.is` change. */
  setState(partial: S | ((state: S) => S), replace?: boolean): void {
    /** Previous snapshot before mutation. */
    const prev = this.#state
    /** Resolved next value from updater function or object. */
    const resolved = typeof partial === 'function' ? (partial as (state: S) => S)(prev) : partial
    /** Next state respecting Zustand `replace` semantics. */
    const next =
      replace || !isPlainObject(prev) || !isPlainObject(resolved)
        ? resolved
        : ({ ...(prev as Record<string, unknown>), ...(resolved as Record<string, unknown>) } as S)
    if (Object.is(next, prev)) return
    this.#state = next
    for (const listener of this.#listeners) listener(next, prev)
  }

  /** Subscribes a listener and returns an unsubscribe disposer. */
  subscribe(listener: (state: S, prevState: S) => void): () => void {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}

/** `IStoreEngine<S>` adapter backed by a Zustand vanilla store. */
class ZustandStoreEngine<S> implements IStoreEngine<S> {
  /** Underlying Zustand `StoreApi<S>`. */
  readonly #api: IZustandStoreLike<S>

  /** Wraps a `zustand/vanilla` store handle. */
  constructor(api: IZustandStoreLike<S>) {
    this.#api = api
  }

  /** Reads the current state snapshot from Zustand. */
  get(): S {
    return this.#api.getState()
  }

  /** Replaces the Zustand state snapshot when `Object.is` unequal. */
  set(next: S): void {
    if (Object.is(this.#api.getState(), next)) return
    this.#api.setState(next, true)
  }

  /** Subscribes to Zustand state transitions. */
  subscribe(listener: () => void): () => void {
    return this.#api.subscribe(() => {
      listener()
    })
  }
}

/** Spec-compliant vanilla Jotai store used when no external `jotai` factory is passed. */
class JotaiVanillaStore implements IJotaiStoreLike {
  /** Atom value map keyed by atom object identity. */
  readonly #values = new WeakMap<object, unknown>()
  /** Atom subscriber sets keyed by atom object identity. */
  readonly #listeners = new WeakMap<object, Set<() => void>>()

  /** Reads an atom's current value or its initial value. */
  get<T>(atom: IJotaiAtomLike<T>): T {
    return this.#values.has(atom) ? (this.#values.get(atom) as T) : (atom.init as T)
  }

  /** Writes a new atom value and notifies subscribers on `Object.is` change. */
  set<T>(atom: IJotaiAtomLike<T>, value: T): void {
    /** Previous atom value. */
    const prev = this.get(atom)
    if (Object.is(prev, value)) return
    this.#values.set(atom, value)
    /** Subscribers attached to this atom. */
    const subs = this.#listeners.get(atom)
    if (!subs) return
    for (const listener of subs) listener()
  }

  /** Subscribes to updates of one atom and returns an unsubscribe disposer. */
  sub<T>(atom: IJotaiAtomLike<T>, listener: () => void): () => void {
    /** Existing subscriber set for this atom. */
    let subs = this.#listeners.get(atom)
    if (!subs) {
      subs = new Set()
      this.#listeners.set(atom, subs)
    }
    subs.add(listener)
    return () => {
      subs.delete(listener)
    }
  }
}

/** `IStoreEngine<S>` adapter backed by a Jotai store + primitive atom. */
class JotaiStoreEngine<S> implements IStoreEngine<S> {
  /** Underlying Jotai store handle. */
  readonly #store: IJotaiStoreLike
  /** Primitive atom holding the state snapshot. */
  readonly #atom: IJotaiAtomLike<S>

  /** Wraps a Jotai store and primitive atom. */
  constructor(store: IJotaiStoreLike, atom: IJotaiAtomLike<S>) {
    this.#store = store
    this.#atom = atom
  }

  /** Reads the atom value from the Jotai store. */
  get(): S {
    return this.#store.get(this.#atom)
  }

  /** Writes the next state snapshot into the Jotai atom when `Object.is` unequal. */
  set(next: S): void {
    if (Object.is(this.#store.get(this.#atom), next)) return
    this.#store.set(this.#atom, next)
  }

  /** Subscribes to Jotai atom updates. */
  subscribe(listener: () => void): () => void {
    return this.#store.sub(this.#atom, listener)
  }
}

/**
 * Creates a Zustand-backed `IStoreEngine<S>` with zero behavioral divergence from `Store`. Uses
 * `zustandFactory` (`zustand/vanilla` `createStore`) when supplied, or the built-in spec-compliant
 * vanilla Zustand engine otherwise.
 */
export function createZustandStoreEngine<S>(
  initial: S,
  zustandFactory?: IZustandCreateStore
): IStoreEngine<S> {
  /** Deep-cloned initial state snapshot. */
  const snapshot = immutableSnapshot(initial)
  /** Underlying Zustand store handle. */
  const api = zustandFactory ? zustandFactory(() => snapshot) : new ZustandVanillaStore(snapshot)
  return new ZustandStoreEngine(api)
}

/**
 * Creates a Jotai-backed `IStoreEngine<S>` with zero behavioral divergence from `Store`. Uses
 * `jotaiFactory` (`{ atom, createStore }` from `jotai`) when supplied, or the built-in
 * spec-compliant Jotai atom store otherwise.
 */
export function createJotaiStoreEngine<S>(
  initial: S,
  jotaiFactory?: IJotaiFactory
): IStoreEngine<S> {
  /** Deep-cloned initial state snapshot. */
  const snapshot = immutableSnapshot(initial)
  /** Primitive atom seeded with the initial snapshot. */
  const atom = jotaiFactory
    ? jotaiFactory.atom(snapshot)
    : ({ init: snapshot } as IJotaiAtomLike<S>)
  /** Underlying Jotai store instance. */
  const store = jotaiFactory ? jotaiFactory.createStore() : new JotaiVanillaStore()
  return new JotaiStoreEngine(store, atom)
}

/** Creates an interchangeable `IStoreEngine<S>` by engine name (`undefined` for `'builtin'`). */
export function createStoreEngine<S>(
  engine: IStoreEngineKind,
  initial: S
): IStoreEngine<S> | undefined {
  if (engine === 'zustand') return createZustandStoreEngine(initial)
  if (engine === 'jotai') return createJotaiStoreEngine(initial)
  return undefined
}

/** Creation options for `Store`. */
export type IStoreOptions<S> = {
  readonly persist?: IStorePersistOptions
  readonly engine?: IStoreEngine<S>
}

/** One structural-sharing state patch operation. */
export type IStatePatchOp =
  | { readonly op: 'set'; readonly path: readonly string[]; readonly value: unknown }
  | { readonly op: 'delete'; readonly path: readonly string[] }
  | { readonly op: 'push'; readonly path: readonly string[]; readonly item: unknown }

/** Resolves browser Web Storage safely (returns undefined outside DOM/sandboxed frames). */
function resolveStorage(kind: 'local' | 'session'): Storage | undefined {
  try {
    return kind === 'local' ? globalThis.localStorage : globalThis.sessionStorage
  } catch {
    return undefined
  }
}

/** Reads a persisted state value when its stored version matches. */
function readPersisted<S>(persist: IStorePersistOptions): S | undefined {
  /** Browser storage handle. */
  const bag = resolveStorage(persist.storage)
  if (!bag) return undefined
  try {
    /** Raw JSON payload. */
    const raw = bag.getItem(persist.key)
    if (!raw) return undefined
    /** Parsed versioned envelope. */
    const parsed = JSON.parse(raw) as { v?: unknown; value?: S }
    return parsed && parsed.v === persist.version ? parsed.value : undefined
  } catch {
    return undefined
  }
}

/** Writes a versioned state envelope to Web Storage, ignoring quota/privacy failures. */
function writePersisted<S>(persist: IStorePersistOptions, value: S): void {
  /** Browser storage handle. */
  const bag = resolveStorage(persist.storage)
  if (!bag) return
  try {
    bag.setItem(persist.key, JSON.stringify({ v: persist.version, value }))
  } catch {
    // Storage unavailable or quota exceeded; keep in-memory state.
  }
}

/** Applies one immutable path write/delete/push step via structural sharing. */
function applyPathStep(
  node: unknown,
  path: readonly string[],
  depth: number,
  op: IStatePatchOp
): unknown {
  if (depth === path.length) {
    if (op.op === 'set') return op.value
    if (op.op === 'push') return Array.isArray(node) ? [...node, op.item] : [op.item]
    return undefined
  }
  /** Current path segment. */
  const key = path[depth]
  /** Shallow copy of the object at this path depth. */
  const base = isPlainObject(node) ? { ...(node as Record<string, unknown>) } : {}
  if (depth === path.length - 1 && op.op === 'delete') {
    delete base[key]
    return base
  }
  base[key] = applyPathStep(base[key], path, depth + 1, op)
  return base
}

/** Applies an ordered batch of immutable structural-sharing state patch operations. */
export function applyStatePatch<S extends Record<string, unknown>>(
  state: S,
  ops: readonly IStatePatchOp[]
): S {
  /** Running patched state. */
  let current: unknown = state
  for (const op of ops) current = applyPathStep(current, op.path, 0, op)
  return current as S
}

/** Framework-neutral reactive store backing generated code. */
export class Store<S extends Record<string, unknown>> {
  /** Deep-cloned initial value retained for `reset()`. */
  readonly #initial: S
  /** Optional Web Storage persistence config. */
  readonly #persist: IStorePersistOptions | undefined
  /** Optional external store engine (e.g. Zustand/Jotai/Redux adapter). */
  readonly #engine: IStoreEngine<S> | undefined
  /** Active listener set when using the built-in engine. */
  readonly #listeners = new Set<() => void>()
  /** Current state snapshot when using the built-in engine. */
  #state: S

  /** Creates a store with optional persistence and external store engine. */
  constructor(initial: S, options?: IStoreOptions<S>) {
    this.#initial = immutableSnapshot(initial)
    this.#persist = options?.persist
    this.#engine = options?.engine
    /** Restored value from Web Storage, if present and matching version. */
    const restored = this.#persist ? readPersisted<S>(this.#persist) : undefined
    this.#state = restored ?? immutableSnapshot(initial)
    if (this.#engine && restored !== undefined) this.#engine.set(restored)
  }

  /** Returns the current state snapshot. */
  get(): S {
    return this.#engine ? this.#engine.get() : this.#state
  }

  /** Replaces the state snapshot when changed and notifies subscribers. */
  set(next: S): void {
    if (Object.is(this.get(), next)) return
    if (this.#engine) {
      this.#engine.set(next)
    } else {
      this.#state = next
      for (const listener of this.#listeners) listener()
    }
    if (this.#persist) writePersisted(this.#persist, next)
  }

  /** Updates the state using a pure projection of the current snapshot. */
  update(change: (current: S) => S): void {
    this.set(change(this.get()))
  }

  /** Sets one top-level field (no-op when `Object.is` equal). */
  setField<K extends keyof S>(field: K, value: S[K]): void {
    /** Current snapshot before update. */
    const current = this.get()
    if (Object.is(current[field], value)) return
    this.set({ ...current, [field]: value })
  }

  /** Applies a batch of structural-sharing patch operations as one notification. */
  patch(ops: readonly IStatePatchOp[]): void {
    if (ops.length === 0) return
    this.set(applyStatePatch(this.get(), ops))
  }

  /** Resets the store back to its cloned initial value. */
  reset(): void {
    this.set(immutableSnapshot(this.#initial))
  }

  /** Subscribes to state changes and returns an unsubscribe function. */
  subscribe(listener: () => void): () => void {
    if (this.#engine) return this.#engine.subscribe(listener)
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }
}
