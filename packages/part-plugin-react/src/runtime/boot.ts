/**
 * Generic client bootstrap runtime helper (`@migaia/part-plugin-react/runtime`): mirrors resource
 * read snapshots into app-scoped stores and adapts plugin/external stores into typed
 * `IBootStoreHandle<S>` instances so generated `boot.ts` modules stay declarative and strongly
 * typed without casts.
 */
import type { IStoreHandle } from '@migaia/part-runtime'

/** Minimal snapshot reader handle accepted by `mirrorResourceRead`. */
export type IBootMirrorReader = {
  readonly get: () => { readonly data?: unknown; readonly status?: string }
  readonly subscribe: (listener: () => void) => () => void
}

/** Minimal app-scoped store handle accepted by `mirrorResourceRead`. */
export type IBootMirrorStore = {
  readonly setField: (field: string, value: unknown) => void
}

/** Typed app-scoped store handle injected into generated `boot.ts` startup hooks. */
export type IBootStoreHandle<S = Record<string, unknown>> = {
  readonly get: () => S
  readonly set: (next: S) => void
  readonly update: (change: (current: S) => S) => void
  readonly setField: (field: string, value: unknown) => void
  readonly subscribe: (listener: () => void) => () => void
}

/** Options controlling one declarative resource-to-store mirror subscription. */
export type IMirrorResourceReadOptions = {
  /** Target store field receiving `snapshot.data` when defined. */
  readonly field: string
  /** Optional target store field receiving `snapshot.status`. */
  readonly statusField?: string
  /** When true, skips writing `field` if `snapshot.data` is an object with `ok: false`. */
  readonly skipOnErrorResult?: boolean
}

/** Updates one top-level field on a record-like state snapshot when `setField` is unavailable. */
function applyFallbackField<S>(current: S, field: string, value: unknown): S {
  if (current === null || typeof current !== 'object') return current
  return { ...(current as Readonly<Record<string, unknown>>), [field]: value } as S
}

/**
 * Class adapter pairing an `IStoreHandle<S>` (built-in, plugin, or external) with a `subscribe`
 * function while preserving prototype methods and exact state type `S`.
 */
class BootStoreAdapter<S> implements IBootStoreHandle<S> {
  /** Underlying store handle providing `get`, `set`, `update`, and optional `setField`. */
  readonly #handle: IStoreHandle<S>
  /** Subscription function notifying listeners on state changes. */
  readonly #subscribe: (listener: () => void) => () => void

  /** Creates a typed boot store adapter around `handle` and `subscribe`. */
  constructor(handle: IStoreHandle<S>, subscribe: (listener: () => void) => () => void) {
    this.#handle = handle
    this.#subscribe = subscribe
  }

  /** Returns the current store state snapshot. */
  get = (): S => this.#handle.get()

  /** Replaces the full store state snapshot. */
  set = (next: S): void => {
    this.#handle.set(next)
  }

  /** Applies an updater callback to the store state. */
  update = (change: (current: S) => S): void => {
    this.#handle.update(change)
  }

  /** Updates a single named field on the store state. */
  setField = (field: string, value: unknown): void => {
    if (typeof this.#handle.setField === 'function') {
      this.#handle.setField(field, value)
      return
    }
    this.#handle.update((current) => applyFallbackField(current, field, value))
  }

  /** Subscribes `listener` to store updates and returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => this.#subscribe(listener)
}

/**
 * Wraps a plugin or external `IStoreHandle<S>` and `subscribe` callback into a strongly typed
 * `IBootStoreHandle<S>` for generated `boot.ts` modules.
 */
export function createBootStoreHandle<S>(
  handle: IStoreHandle<S>,
  subscribe: (listener: () => void) => () => void
): IBootStoreHandle<S> {
  return new BootStoreAdapter<S>(handle, subscribe)
}

/** Copies the latest snapshot fields from `reader` into `store` according to `options`. */
function syncMirrorSnapshot(
  store: IBootMirrorStore,
  reader: IBootMirrorReader,
  options: IMirrorResourceReadOptions
): void {
  /** Current resource read snapshot. */
  const snap = reader.get()
  /** True when `snap.data` is a structured error envelope `{ ok: false }` skipped by config. */
  const isErrorEnvelope =
    options.skipOnErrorResult === true &&
    typeof snap.data === 'object' &&
    snap.data !== null &&
    (snap.data as { readonly ok?: unknown }).ok === false
  if (snap.data !== undefined && !isErrorEnvelope) {
    store.setField(options.field, snap.data)
  }
  if (options.statusField !== undefined && snap.status !== undefined) {
    store.setField(options.statusField, snap.status)
  }
}

/**
 * Mirrors `reader` snapshots synchronously into `store` and subscribes for subsequent updates.
 * Returns the unsubscribe disposer.
 */
export function mirrorResourceRead(
  store: IBootMirrorStore,
  reader: IBootMirrorReader,
  options: IMirrorResourceReadOptions
): () => void {
  syncMirrorSnapshot(store, reader, options)
  return reader.subscribe(() => syncMirrorSnapshot(store, reader, options))
}
