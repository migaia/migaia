/**
 * One order for draft writes that read the page when they run: a step text commit (server edit,
 * then the page read back into the draft) and a step move. A move dropped while a text is still
 * being written then runs on the page that holds the text, and the text lands on the step it was
 * typed into, because it runs before the move changes the step's index.
 *
 * A write queued with a key is skipped when a newer write with the same key is queued before it
 * starts: a text field committed again while it waits then sends only its newest text, and a move
 * dropped after it waits for one server edit instead of one per commit.
 */
import { defineHelper } from '@migaia/part-host'

/** Keeps the chain going after a failed task; the failure stays with that task's caller. */
function settled(): undefined {
  return undefined
}

/** First-in, first-out runner of async draft writes. */
class DraftWriteOrder {
  /** Promise of the last task queued; the next task starts when it settles. */
  #tail: Promise<unknown> = Promise.resolve()
  /** Newest queued ticket of each key; a task whose ticket is no longer here was superseded. */
  readonly #newest = new Map<string, symbol>()

  /** Runs `task` after every task queued before it; resolves or rejects with the task. */
  run<T>(task: () => Promise<T>): Promise<T> {
    /** Result of `task`, started once the queue reaches it. */
    const result = this.#tail.then(task)
    this.#tail = result.then(settled, settled)
    return result
  }

  /**
   * Runs `task` like `run`, unless a newer task with the same `key` is queued before it starts; a
   * superseded task resolves `undefined` without running.
   */
  runNewest<T>(key: string, task: () => Promise<T>): Promise<T | undefined> {
    /** Ticket that marks this task as the newest of `key`. */
    const ticket = Symbol(key)
    this.#newest.set(key, ticket)
    return this.run(() => this.#runIfNewest(key, ticket, task))
  }

  /** Runs `task` when `ticket` is still the newest of `key`, and clears the key as it starts. */
  #runIfNewest<T>(key: string, ticket: symbol, task: () => Promise<T>): Promise<T | undefined> {
    if (this.#newest.get(key) !== ticket) return Promise.resolve(undefined)
    this.#newest.delete(key)
    return task()
  }
}

/** Write order shared by the editor effects of one browser tab. */
export const draftWriteOrder = new DraftWriteOrder()

export default defineHelper({})
