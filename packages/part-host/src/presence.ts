/**
 * Presence data shared by every server that lets a person and the agent see each other (the local
 * Vite dev server and the hosted service): numbered feeds read from a cursor, the problems a dev
 * preview reports, and the page and selection a person views. Pure data; no Node, Vite or HTTP.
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

/** Preview problems kept per project: the latest of a preview session is what the agent needs. */
export const MAX_PROBLEMS = 50

/** Longest problem message kept; a stack-sized message would crowd the agent's answer. */
const MAX_PROBLEM_MESSAGE = 2000

/** One problem a dev preview reported (`POST /__part/preview/problem`). */
export type IPreviewProblemReport = {
  readonly kind: string
  readonly message: string
  readonly name?: string
  readonly source?: string
  readonly code?: string
  readonly page?: string
  readonly ts: number
}

/** Page and selection the person views in the editor (`POST /__part/agent/viewing`). */
export type IAgentMapViewing = {
  readonly page: string
  readonly selected: readonly string[]
  readonly ts: number
}

/** String field `key` of `body`, if it is one. */
function textField(body: Readonly<Record<string, unknown>>, key: string): string | undefined {
  return typeof body[key] === 'string' ? (body[key] as string) : undefined
}

/** Optional text fields a problem keeps when the preview sent them. */
const PROBLEM_TEXT_FIELDS = ['name', 'source', 'code', 'page'] as const

/** Problem kept for a posted body at time `now` (its own `ts` when it sent a number). */
export function problemOf(
  body: Readonly<Record<string, unknown>>,
  now: number
): IPreviewProblemReport {
  /** Optional text fields present in the body. */
  const optional: Record<string, string> = {}
  // Bounded by PROBLEM_TEXT_FIELDS (4 keys, a module constant).
  for (const key of PROBLEM_TEXT_FIELDS) {
    /** Field value. */
    const value = textField(body, key)
    if (value !== undefined) optional[key] = value
  }
  return {
    kind: textField(body, 'kind') ?? 'error',
    message: (textField(body, 'message') ?? '').slice(0, MAX_PROBLEM_MESSAGE),
    ...optional,
    ts: typeof body.ts === 'number' ? body.ts : now
  }
}

/** View kept for a posted body at time `now`: the page id and the selected addresses. */
export function viewingOf(body: Readonly<Record<string, unknown>>, now: number): IAgentMapViewing {
  /** Selected addresses given. */
  const selected: string[] = []
  if (Array.isArray(body.selected))
    for (const entry of body.selected) if (typeof entry === 'string') selected.push(entry)
  return { page: textField(body, 'page') ?? '', selected, ts: now }
}
