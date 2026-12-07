/**
 * Bounded feed of numbered entries per project, read from a cursor: an editor on another origin
 * polls it for what is new (agent calls, preview problems) instead of receiving HMR events.
 */

/** Entries after a cursor, and the cursor to read from next. */
export type IFeedPage<T> = { readonly cursor: number; readonly items: readonly T[] }

/** Feed of the last `capacity` entries per project, each numbered from 1 by its project. */
export class SequencedFeed<T extends object> {
  /** Entries kept, at most `capacity` per project, oldest first. */
  readonly #lists = new Map<string, (T & { readonly seq: number })[]>()
  /** Number of the newest entry per project. */
  readonly #seq = new Map<string, number>()
  /** Entries kept per project. */
  readonly #capacity: number

  /** Creates an empty feed keeping `capacity` entries per project. */
  constructor(capacity: number) {
    this.#capacity = capacity
  }

  /** Appends `entry` to the feed of `projectId`; returns it with its number. */
  push(projectId: string, entry: T): T & { readonly seq: number } {
    /** Number of the new entry. */
    const seq = (this.#seq.get(projectId) ?? 0) + 1
    this.#seq.set(projectId, seq)
    /** Entry as kept. */
    const numbered = { ...entry, seq }
    /** Entries of the project. */
    let list = this.#lists.get(projectId)
    if (list === undefined) {
      list = []
      this.#lists.set(projectId, list)
    }
    list.push(numbered)
    // Bounded by the fixed capacity; one eviction per push.
    if (list.length > this.#capacity) list.shift()
    return numbered
  }

  /** Kept entries of `projectId`, oldest first. */
  all(projectId: string): readonly (T & { readonly seq: number })[] {
    return [...(this.#lists.get(projectId) ?? [])]
  }

  /** Kept entries of `projectId` numbered after `after`, oldest first. */
  after(projectId: string, after: number): IFeedPage<T & { readonly seq: number }> {
    /** Entries after the cursor. */
    const items: (T & { readonly seq: number })[] = []
    // Bounded by the fixed capacity.
    for (const entry of this.#lists.get(projectId) ?? []) if (entry.seq > after) items.push(entry)
    return { cursor: this.#seq.get(projectId) ?? 0, items }
  }
}

/** Cursor named by a feed request's `after` query value; 0 when absent or not a number. */
export function feedCursor(value: string | null): number {
  /** Parsed cursor. */
  const after = Number(value ?? 0)
  return Number.isFinite(after) ? after : 0
}
