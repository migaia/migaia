/**
 * Shell FIFO dialog queue (`plugins/shell/dialog-queue.ts`, `shell R6`): Ensures strictly one modal
 * dialog is active at a time and settles each `open()` Promise in FIFO order upon confirm or
 * cancel.
 */

/** Dialog specification accepted by `DialogQueue.open`. */
export type IDialogSpec = {
  readonly id?: string
  readonly title: string
  readonly body: string
  readonly confirmLabel?: string
  readonly cancelLabel?: string
}

/** Public immutable representation of an active or queued dialog entry. */
export type IDialogItem = {
  readonly id: string
  readonly title: string
  readonly body: string
  readonly confirmLabel: string
  readonly cancelLabel: string
}

/** Immutable snapshot returned by `DialogQueue.get()`. */
export type IDialogQueueSnapshot = {
  /** Currently displayed dialog, or `undefined` when the queue is idle. */
  readonly active: IDialogItem | undefined
  /** Number of dialogs waiting behind `active`. */
  readonly pendingCount: number
  /** Total dialogs currently in the queue (`active` + waiting). */
  readonly queueLength: number
}

/** Internal queued entry pairing public dialog data with its Promise resolver. */
type IQueuedDialog = {
  readonly item: IDialogItem
  readonly resolve: (confirmed: boolean) => void
}

/** Deferred boolean Promise pair returned by `createDeferredBoolean`. */
type IDeferredBoolean = {
  readonly promise: Promise<boolean>
  readonly resolve: (confirmed: boolean) => void
}

/** Creates a deferred boolean Promise resolved when the user confirms or cancels a dialog. */
function createDeferredBoolean(): IDeferredBoolean {
  /** Captured Promise resolver assigned synchronously by the executor. */
  let resolveRef!: (confirmed: boolean) => void
  /** Promise returned to the `DialogQueue.open` caller. */
  const promise = new Promise<boolean>((resolve) => {
    resolveRef = resolve
  })
  return { promise, resolve: resolveRef }
}

/** Creates an unsubscribe callback bound to `listeners` without nested closures in class fields. */
function createUnsubscribe(listeners: Set<() => void>, listener: () => void): () => void {
  return () => {
    listeners.delete(listener)
  }
}

/** Strictly FIFO modal dialog queue with cursor-based O(1) dequeue and reactive snapshots. */
export class DialogQueue {
  /** Currently displayed dialog entry, if any. */
  #active: IQueuedDialog | undefined = undefined
  /** Cursor-queued waiting dialogs in strict FIFO order. */
  #pending: IQueuedDialog[] = []
  /** Current read head into `#pending` (avoids O(n) `shift`). */
  #head = 0
  /** Monotonic sequence counter for auto-generated dialog IDs. */
  #seq = 0
  /** Subscribers notified whenever `#snapshot` changes. */
  readonly #listeners = new Set<() => void>()
  /** Latest immutable snapshot returned by `get()`. */
  #snapshot: IDialogQueueSnapshot = { active: undefined, pendingCount: 0, queueLength: 0 }

  /**
   * Enqueues a dialog strictly FIFO. Opens immediately when idle, or waits behind existing dialogs.
   * Resolves to `true` on `confirm()` and `false` on `cancel()`.
   */
  open(spec: IDialogSpec): Promise<boolean> {
    this.#seq += 1
    /** Public dialog descriptor normalized with default button labels. */
    const item: IDialogItem = {
      id: spec.id ?? `dialog-${this.#seq}`,
      title: spec.title,
      body: spec.body,
      confirmLabel: spec.confirmLabel ?? 'Confirm',
      cancelLabel: spec.cancelLabel ?? 'Cancel'
    }
    const { promise, resolve } = createDeferredBoolean()
    /** Internal queue entry pairing `item` with its Promise resolver. */
    const entry: IQueuedDialog = { item, resolve }
    if (this.#active === undefined) {
      this.#active = entry
    } else {
      this.#pending.push(entry)
    }
    this.#commit()
    return promise
  }

  /** Confirms the active dialog (resolving `true`) and opens the next queued dialog if present. */
  confirm = (): boolean => this.#settleActive(true)

  /** Cancels the active dialog (resolving `false`) and opens the next queued dialog if present. */
  cancel = (): boolean => this.#settleActive(false)

  /** Returns the current immutable queue snapshot. */
  get = (): IDialogQueueSnapshot => this.#snapshot

  /** Subscribes a listener to queue changes; returns an unsubscribe callback. */
  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener)
    return createUnsubscribe(this.#listeners, listener)
  }

  /** Settles the active dialog, advances FIFO state before resolving, and notifies subscribers. */
  #settleActive(confirmed: boolean): boolean {
    if (this.#active === undefined) return false
    /** Settled active dialog entry. */
    const settled = this.#active
    if (this.#head < this.#pending.length) {
      this.#active = this.#pending[this.#head]
      this.#head += 1
      if (this.#head > 32 && this.#head * 2 >= this.#pending.length) {
        this.#pending = this.#pending.slice(this.#head)
        this.#head = 0
      }
    } else {
      this.#active = undefined
      this.#pending = []
      this.#head = 0
    }
    this.#commit()
    settled.resolve(confirmed)
    return true
  }

  /** Publishes a fresh immutable snapshot and notifies all subscribed listeners. */
  #commit(): void {
    /** Count of dialogs queued behind the active one. */
    const pendingCount = this.#pending.length - this.#head
    /** Total dialogs in queue including the active one. */
    const queueLength = (this.#active !== undefined ? 1 : 0) + pendingCount
    this.#snapshot = {
      active: this.#active?.item,
      pendingCount,
      queueLength
    }
    for (const listener of this.#listeners) listener()
  }
}

/** Shared singleton shell dialog queue used by `ShellDialogHostProvider`. */
export const dialogQueue = new DialogQueue()

/** Canonical alias for the shared singleton shell dialog queue. */
export const shellDialogQueue = dialogQueue
