/**
 * One order for draft writes that read the page when they run: a step text commit (server edit,
 * then the page read back into the draft) and a step move. A move dropped while a text is still
 * being written then runs on the page that holds the text, and the text lands on the step it was
 * typed into, because it runs before the move changes the step's index.
 *
 * A write queued with a key is skipped when a newer write with the same key is queued before it
 * starts and no plain write was queued between them: a text field committed again while it waits
 * then sends only its newest text, and a move dropped after it waits for one server edit instead of
 * one per commit. A plain write (a move, a node edit) is a barrier, because it can change what a
 * key's step path names.
 */
import { defineHelper } from '@migaia/part-host'
import type { IDraftState } from '../stores/draft.ts'

/**
 * Page and node a queued write edits, read when the user makes the edit. The selection may move on
 * while the write waits; the write still lands on this node.
 */
export type IDraftWriteTarget = { readonly pageId: string; readonly nodeId: string }

/** Target of an edit made on `draft` now: its page and selected node; undefined without either. */
export function writeTargetOf(draft: IDraftState): IDraftWriteTarget | undefined {
  if (draft.page === undefined || draft.selected === undefined) return undefined
  return { pageId: draft.page.id, nodeId: draft.selected }
}

/** First-in, first-out runner of async draft writes. */
class DraftWriteOrder {
  /** Promise of the last task queued; the next task starts when it settles. */
  #tail: Promise<unknown> = Promise.resolve()
  /** Newest queued ticket of each key; a task whose ticket is no longer here was superseded. */
  readonly #newest = new Map<string, symbol>()
  /** Count of plain writes queued so far; keyed tasks only supersede tasks of the same count. */
  #barriers = 0
  /** Tasks queued or running that have not settled yet. */
  #pending = 0

  /**
   * True while a queued write has not settled. Its page edit may not be in the draft yet, so a
   * reload of the page from the server waits until it is.
   */
  get busy(): boolean {
    return this.#pending > 0
  }

  /**
   * Runs `task` after every task queued before it; resolves or rejects with the task. Keyed tasks
   * queued before it are never superseded by keyed tasks queued after it.
   */
  run<T>(task: () => Promise<T>): Promise<T> {
    this.#barriers += 1
    return this.#enqueue(task)
  }

  /** Appends `task` to the queue. */
  #enqueue<T>(task: () => Promise<T>): Promise<T> {
    this.#pending += 1
    /** Result of `task`, started once the queue reaches it. */
    const result = this.#tail.then(task)
    // A failed task keeps the chain going; the failure stays with that task's caller.
    this.#tail = result.then(
      () => this.#settle(),
      () => this.#settle()
    )
    return result
  }

  /** Counts one queued task as settled. */
  #settle(): void {
    this.#pending -= 1
  }

  /**
   * Queues `task` without a barrier and runs it, unless a newer task with the same `key` is queued
   * before it starts with no plain write between them; a superseded task resolves `undefined`.
   */
  runNewest<T>(key: string, task: () => Promise<T>): Promise<T | undefined> {
    /** `key` within the writes queued since the last plain write. */
    const scoped = JSON.stringify([this.#barriers, key])
    /** Ticket that marks this task as the newest of `scoped`. */
    const ticket = Symbol(key)
    this.#newest.set(scoped, ticket)
    return this.#enqueue(() => this.#runIfNewest(scoped, ticket, task))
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
