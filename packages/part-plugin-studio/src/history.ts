/** One undoable step: the document before and after an edit of one blueprint. */
export type IHistoryStep<TDocument> = {
  readonly blueprintId: string
  readonly before: TDocument
  readonly after: TDocument
}

/**
 * Undo and redo of edits in a ring buffer of `capacity` steps: pushing beyond capacity drops the
 * oldest step; every operation is O(1). A push clears the redo side.
 */
export class EditHistory<TDocument> {
  /** Number of steps kept. */
  readonly capacity: number
  /** Ring storage. */
  readonly #ring: (IHistoryStep<TDocument> | undefined)[]
  /** Index of the next push. */
  #head = 0
  /** Steps that can be undone. */
  #undoable = 0
  /** Steps that can be redone. */
  #redoable = 0

  /** Creates an empty history. */
  constructor(capacity = 100) {
    this.capacity = capacity
    this.#ring = Array.from({ length: capacity })
  }

  /** Records a step. */
  push(step: IHistoryStep<TDocument>): void {
    this.#ring[this.#head] = step
    this.#head = (this.#head + 1) % this.capacity
    this.#undoable = Math.min(this.#undoable + 1, this.capacity)
    this.#redoable = 0
  }

  /** Step `undo` would return, without moving it; undefined when nothing is left. */
  peekUndo(): IHistoryStep<TDocument> | undefined {
    return this.#undoable === 0
      ? undefined
      : this.#ring[(this.#head - 1 + this.capacity) % this.capacity]
  }

  /** Step `redo` would return, without moving it; undefined when nothing is left. */
  peekRedo(): IHistoryStep<TDocument> | undefined {
    return this.#redoable === 0 ? undefined : this.#ring[this.#head]
  }

  /** Step to undo, moving it to the redo side; undefined when nothing is left. */
  undo(): IHistoryStep<TDocument> | undefined {
    if (this.#undoable === 0) return undefined
    this.#head = (this.#head - 1 + this.capacity) % this.capacity
    this.#undoable -= 1
    this.#redoable += 1
    return this.#ring[this.#head]
  }

  /** Step to redo; undefined when nothing is left. */
  redo(): IHistoryStep<TDocument> | undefined {
    if (this.#redoable === 0) return undefined
    /** Step at the head. */
    const step = this.#ring[this.#head]
    this.#head = (this.#head + 1) % this.capacity
    this.#redoable -= 1
    this.#undoable += 1
    return step
  }
}
