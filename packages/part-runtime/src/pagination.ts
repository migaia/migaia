/**
 * Pagination controller and snapshot contracts (`framework/core/pagination.ts`, State R16): Manages
 * `{ index, size, total }` state with automatic `page.index = 1` resets whenever any watched store
 * field in `resetPageOn` changes.
 */

/** Page metadata carried by `IPageSnapshot` and `PaginationController`. */
export type IPageInfo = {
  readonly index: number
  readonly size: number
  readonly total: number
}

/** Standard paginated list payload returned by paginated resource reads (State R16). */
export type IPageSnapshot<T = unknown> = {
  readonly items: readonly T[]
  readonly page: IPageInfo
}

/** Declarative pagination options configured on `defineResource({ paginate })`. */
export type IPaginateConfig = {
  readonly defaultSize?: number
  readonly resetPageOn?: readonly string[]
}

/** Construction options for `PaginationController`. */
export type IPaginationOptions = {
  readonly defaultSize?: number
  readonly initialPage?: number
  readonly initialTotal?: number
}

/** External store field watcher passed to `PaginationController.bindResetWatchers`. */
export type IPaginationResetWatcher = {
  readonly getValue: () => unknown
  readonly subscribe: (onChange: () => void) => () => void
}

/** Named watcher binding comparing previous and current field values without nested closures. */
class ResetFieldBinding {
  /** Watched store field getter & subscribe pair. */
  readonly #watcher: IPaginationResetWatcher
  /** Callback invoked when the watched field value changes via `Object.is`. */
  readonly #onChanged: () => void
  /** Last observed field value for change detection. */
  #lastValue: unknown
  /** Unsubscribe function returned by `#watcher.subscribe`. */
  #unsub: (() => void) | undefined

  /** Captures the initial field value and subscribes to future store changes. */
  constructor(watcher: IPaginationResetWatcher, onChanged: () => void) {
    this.#watcher = watcher
    this.#onChanged = onChanged
    this.#lastValue = watcher.getValue()
    this.#unsub = watcher.subscribe(this.#handleStoreUpdate)
  }

  /** Checks whether the watched field changed and triggers `#onChanged` when different. */
  #handleStoreUpdate = (): void => {
    /** Current field value read after a store notification. */
    const nextValue = this.#watcher.getValue()
    if (Object.is(nextValue, this.#lastValue)) return
    this.#lastValue = nextValue
    this.#onChanged()
  }

  /** Unsubscribes this field watcher cleanly. */
  dispose = (): void => {
    this.#unsub?.()
    this.#unsub = undefined
  }
}

/** Normalizes a numeric page index or page size to a positive integer >= 1. */
function clampPositiveInt(value: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.max(1, Math.floor(value))
}

/**
 * Stateful pagination controller supporting `setPage`, `setPageSize`, `setTotal`, and
 * `resetPageOn`.
 */
export class PaginationController {
  /** Current 1-based page index. */
  #index: number
  /** Current page size (items per page). */
  #size: number
  /** Total available items reported by the latest load. */
  #total: number
  /** Cached immutable `IPageInfo` snapshot for referential stability in `useSyncExternalStore`. */
  #page: IPageInfo
  /** Active subscribers notified when `index`, `size`, or `total` changes. */
  readonly #listeners = new Set<() => void>()
  /** Active `resetPageOn` field watcher bindings disposed on cleanup. */
  readonly #watchers = new Set<ResetFieldBinding>()

  /** Creates a pagination controller defaulting to page `1` and size `20`. */
  constructor(options?: IPaginationOptions) {
    this.#index = clampPositiveInt(options?.initialPage ?? 1, 1)
    this.#size = clampPositiveInt(options?.defaultSize ?? 20, 20)
    this.#total = Math.max(0, Math.floor(options?.initialTotal ?? 0))
    this.#page = { index: this.#index, size: this.#size, total: this.#total }
  }

  /** Current 1-based page index. */
  get index(): number {
    return this.#index
  }

  /** Current page size. */
  get size(): number {
    return this.#size
  }

  /** Latest known total item count. */
  get total(): number {
    return this.#total
  }

  /** Returns the current cached `IPageInfo` snapshot. */
  getPage = (): IPageInfo => this.#page

  /**
   * Sets the 1-based page index (clamped >= 1); notifies listeners if changed and returns true when
   * changed.
   */
  setPage(index: number): boolean {
    /** Clamped positive integer page index. */
    const next = clampPositiveInt(index, 1)
    if (next === this.#index) return false
    this.#index = next
    this.#commit()
    return true
  }

  /**
   * Sets the page size (clamped >= 1) and resets `page.index` back to `1`; returns true when
   * changed.
   */
  setPageSize(size: number): boolean {
    /** Clamped positive integer page size. */
    const nextSize = clampPositiveInt(size, this.#size)
    if (nextSize === this.#size && this.#index === 1) return false
    this.#size = nextSize
    this.#index = 1
    this.#commit()
    return true
  }

  /** Updates the known total item count without changing `index` or `size`. */
  setTotal(total: number): void {
    /** Clamped non-negative integer total. */
    const nextTotal = Number.isFinite(total) ? Math.max(0, Math.floor(total)) : this.#total
    if (nextTotal === this.#total) return
    this.#total = nextTotal
    this.#commit()
  }

  /** Resets `page.index` back to `1`; notifies listeners if changed and returns true when changed. */
  resetPage = (): boolean => {
    return this.setPage(1)
  }

  /**
   * Attaches store-field watchers corresponding to `paginate.resetPageOn`. Whenever any watched
   * field changes, `page.index` automatically resets to `1`. Returns a detach callback removing
   * only the watchers registered by this call.
   */
  bindResetWatchers(watchers: readonly IPaginationResetWatcher[]): () => void {
    /** Bindings created by this registration call. */
    const created: ResetFieldBinding[] = []
    for (const watcher of watchers) {
      const binding = new ResetFieldBinding(watcher, this.#onResetFieldChanged)
      this.#watchers.add(binding)
      created.push(binding)
    }
    return () => {
      for (const binding of created) {
        binding.dispose()
        this.#watchers.delete(binding)
      }
    }
  }

  /** Wraps a page of `items` and optional `total` into a canonical `IPageSnapshot<T>`. */
  toPageSnapshot<T>(items: readonly T[], total?: number): IPageSnapshot<T> {
    if (total !== undefined) this.setTotal(total)
    return { items, page: this.#page }
  }

  /** Subscribes a listener to page changes; returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return () => {
      this.#listeners.delete(listener)
    }
  }

  /** Detaches all active `resetPageOn` watchers. */
  dispose(): void {
    for (const binding of this.#watchers) binding.dispose()
    this.#watchers.clear()
  }

  /** Callback invoked when any watched `resetPageOn` field changes. */
  #onResetFieldChanged = (): void => {
    this.resetPage()
  }

  /** Rebuilds the cached `#page` snapshot and notifies all active subscribers. */
  #commit(): void {
    this.#page = { index: this.#index, size: this.#size, total: this.#total }
    for (const listener of this.#listeners) listener()
  }
}
