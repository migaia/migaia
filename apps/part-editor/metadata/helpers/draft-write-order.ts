/**
 * One order for draft writes that read the page when they run: a step text commit (server edit,
 * then the page read back into the draft) and a step move. A move dropped while a text is still
 * being written then runs on the page that holds the text, and the text lands on the step it was
 * typed into, because it runs before the move changes the step's index.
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

  /** Runs `task` after every task queued before it; resolves or rejects with the task. */
  run<T>(task: () => Promise<T>): Promise<T> {
    /** Result of `task`, started once the queue reaches it. */
    const result = this.#tail.then(task)
    this.#tail = result.then(settled, settled)
    return result
  }
}

/** Write order shared by the editor effects of one browser tab. */
export const draftWriteOrder = new DraftWriteOrder()

export default defineHelper({})
