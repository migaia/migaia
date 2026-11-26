import { effectiveTags, normalizeVersionNote } from '@migaia/part-contract/commands'
import type {
  IHistoryEntry,
  IHistoryFilter,
  IVersionAnnotation,
  IVersionAnnotationInput,
  IVersionNote,
  IVersionNoteInput
} from '@migaia/part-contract/commands'
import type { IAuthorKind } from '@migaia/part-contract'
import type { IResolvedPrincipal } from './identity/types.ts'
import type { IVersionEvent } from './records.ts'
import type { ICatalogKv } from './store.ts'
import { HistoryStoreKey } from './text.ts'

/** Author of a version: the calling principal and its kind. */
export type IAuthor = { readonly id: string; readonly kind: IAuthorKind }

/** Author of a principal; app-only calls are recorded by their sort. */
export function authorOf(principal: IResolvedPrincipal): IAuthor {
  return {
    id: principal.id === '' ? principal.sort : principal.id,
    kind: principal.sort === 'agent' ? 'agent' : 'human'
  }
}

/** Stored note: the caller's fields (trimmed title, deduplicated tags) plus origin fields. */
export function versionNote(
  input: IVersionNoteInput | undefined,
  author: IAuthor,
  at: string,
  defaults: IVersionNoteInput = {}
): IVersionNote {
  return {
    ...defaults,
    ...normalizeVersionNote(input ?? {}),
    author: author.id,
    authorKind: author.kind,
    createdAt: at
  }
}

/** Filter index dimensions; a fixed table of four. */
const Dimension = { tag: 'vtag', type: 'vtype', author: 'vauthor', kind: 'vkind' } as const

/** Stored counter: the last sequence and the last timestamp (timestamps never go back). */
type ICounter = { readonly seq: number; readonly at: string }

/** Scan budget per page slot. */
const SCAN_FACTOR = 4

/** True when an event passes every condition of a filter (each list matches any of its values). */
function eventMatches(
  event: IVersionEvent,
  tags: readonly string[],
  filter: IHistoryFilter
): boolean {
  // Effective tags grow with annotations, so membership goes through one Set.
  /** Tags of the entry. */
  const present = new Set(tags)
  if (filter.tags !== undefined && !filter.tags.some((tag) => present.has(tag))) return false
  if (
    filter.changeTypes !== undefined &&
    !filter.changeTypes.includes(event.note.changeType as never)
  )
    return false
  if (filter.authors !== undefined && !filter.authors.includes(event.note.author)) return false
  if (filter.authorKinds !== undefined && !filter.authorKinds.includes(event.note.authorKind))
    return false
  if (filter.kinds !== undefined && !filter.kinds.includes(event.kind)) return false
  if (filter.origins !== undefined && !filter.origins.includes(event.origin as never)) return false
  if (filter.from !== undefined && event.at < filter.from) return false
  return filter.to === undefined || event.at <= filter.to
}

/**
 * The version history of one owner (a project or a material) inside one transaction: events keyed
 * by inverted sequence (newest first in key order), a reference index, one index per filter
 * dimension and annotations per reference. Appends are O(tags); pages scan at most `4 × limit`
 * index keys.
 */
export class HistoryIndex {
  /** Transaction or root view. */
  readonly #kv: ICatalogKv
  /** Owner prefix. */
  readonly #owner: string

  /** Binds the index to a view and an owner prefix. */
  constructor(kv: ICatalogKv, owner: string) {
    this.#kv = kv
    this.#owner = owner
  }

  /** Next sequence and a timestamp not before the previous one; stores the counter. */
  async next(now: string): Promise<ICounter> {
    /** Previous counter. */
    const previous = await this.#kv.json<ICounter>(HistoryStoreKey.seq(this.#owner))
    /** Next counter. */
    const counter = {
      seq: (previous?.seq ?? 0) + 1,
      at: previous !== undefined && previous.at > now ? previous.at : now
    }
    await this.#kv.put(HistoryStoreKey.seq(this.#owner), counter)
    return counter
  }

  /** Appends an event (with its counter) and its reference and filter index keys. */
  async append(event: IVersionEvent): Promise<void> {
    /** Main key. */
    const key = HistoryStoreKey.event(this.#owner, event.seq)
    await this.#kv.put(key, event)
    await this.#kv.put(HistoryStoreKey.ref(this.#owner, event.ref), key)
    for (const tag of event.note.tags ?? []) await this.#index(Dimension.tag, tag, event.seq, key)
    if (event.note.changeType !== undefined)
      await this.#index(Dimension.type, event.note.changeType, event.seq, key)
    await this.#index(Dimension.author, event.note.author, event.seq, key)
    await this.#index(Dimension.kind, event.note.authorKind, event.seq, key)
  }

  /** Writes one filter index key. */
  #index(dimension: string, value: string, seq: number, key: string): Promise<void> {
    return this.#kv.put(HistoryStoreKey.index(this.#owner, dimension, value, seq), key)
  }

  /** The event of a canonical reference, or undefined. */
  async eventOf(ref: string): Promise<IVersionEvent | undefined> {
    /** Main key. */
    const key = await this.#kv.json<string>(HistoryStoreKey.ref(this.#owner, ref))
    return key === undefined ? undefined : this.#kv.json<IVersionEvent>(key)
  }

  /** Appends an annotation to an event and indexes its tags; returns the stored annotation. */
  async annotate(
    event: IVersionEvent,
    input: IVersionAnnotationInput,
    author: IAuthor,
    now: string
  ): Promise<IVersionAnnotation> {
    /** Counter of the annotation. */
    const counter = await this.next(now)
    /** Stored annotation. */
    const annotation: IVersionAnnotation = {
      ref: event.ref,
      ...(input.text === undefined ? {} : { text: input.text }),
      ...(input.tags === undefined ? {} : { tags: [...new Set(input.tags)] }),
      author: author.id,
      authorKind: author.kind,
      createdAt: counter.at
    }
    await this.#kv.put(HistoryStoreKey.note(this.#owner, event.ref, counter.seq), annotation)
    for (const tag of annotation.tags ?? [])
      await this.#index(
        Dimension.tag,
        tag,
        event.seq,
        HistoryStoreKey.event(this.#owner, event.seq)
      )
    return annotation
  }

  /** Removes an event with its reference key, index keys (annotation tags too) and annotations. */
  async remove(event: IVersionEvent): Promise<void> {
    await this.#kv.remove(HistoryStoreKey.event(this.#owner, event.seq))
    await this.#kv.remove(HistoryStoreKey.ref(this.#owner, event.ref))
    /** Tags of the event and its annotations. */
    const tags = new Set(event.note.tags ?? [])
    for (const annotation of await this.annotations(event.ref))
      for (const tag of annotation.tags ?? []) tags.add(tag)
    for (const tag of tags)
      await this.#kv.remove(HistoryStoreKey.index(this.#owner, Dimension.tag, tag, event.seq))
    if (event.note.changeType !== undefined)
      await this.#kv.remove(
        HistoryStoreKey.index(this.#owner, Dimension.type, event.note.changeType, event.seq)
      )
    await this.#kv.remove(
      HistoryStoreKey.index(this.#owner, Dimension.author, event.note.author, event.seq)
    )
    await this.#kv.remove(
      HistoryStoreKey.index(this.#owner, Dimension.kind, event.note.authorKind, event.seq)
    )
    await this.#kv.removePrefix(HistoryStoreKey.notePrefix(this.#owner, event.ref))
  }

  /** Annotations of one reference, oldest first; linear in their number. */
  async annotations(ref: string): Promise<IVersionAnnotation[]> {
    return (
      await this.#kv.scan<IVersionAnnotation>(HistoryStoreKey.notePrefix(this.#owner, ref))
    ).map((entry) => entry.value)
  }

  /** Output entry of an event with its effective tags and annotations. */
  async entryOf(event: IVersionEvent): Promise<IHistoryEntry & Record<string, unknown>> {
    /** Annotations. */
    const annotations = await this.annotations(event.ref)
    return {
      ref: event.ref,
      kind: event.kind,
      ...(event.origin === undefined ? {} : { origin: event.origin }),
      ...(event.contentHash === undefined ? {} : { contentHash: event.contentHash }),
      ...(event.label === undefined ? {} : { label: event.label }),
      ...(event.env === undefined ? {} : { env: event.env }),
      ...(event.from === undefined ? {} : { from: event.from }),
      ...(event.buildId === undefined ? {} : { buildId: event.buildId }),
      ...(event.artifactHash === undefined ? {} : { artifactHash: event.artifactHash }),
      ...(event.rev === undefined ? {} : { rev: event.rev }),
      ...(event.sequence === undefined ? {} : { sequence: event.sequence }),
      note: event.note,
      tags: effectiveTags(event.note, annotations),
      annotations,
      createdAt: event.at
    }
  }

  /** Prefix of the index a filter scans: one single-valued dimension, else the main list. */
  #prefixOf(filter: IHistoryFilter): { readonly prefix: string; readonly indexed: boolean } {
    /** Single-valued dimensions in preference order. */
    const choices: [string, readonly string[] | undefined][] = [
      [Dimension.tag, filter.tags],
      [Dimension.author, filter.authors],
      [Dimension.type, filter.changeTypes],
      [Dimension.kind, filter.authorKinds]
    ]
    for (const [dimension, values] of choices)
      if (values !== undefined && values.length === 1)
        return {
          prefix: HistoryStoreKey.indexPrefix(this.#owner, dimension, values[0] as string),
          indexed: true
        }
    return { prefix: HistoryStoreKey.eventPrefix(this.#owner), indexed: false }
  }

  /**
   * One page newest first. The scan reads at most `4 × limit` index keys; a sparse filter returns
   * what matched plus `next`, so a request's work is linear in the page size.
   */
  async page(
    filter: IHistoryFilter,
    page: { readonly limit: number; readonly cursor?: string }
  ): Promise<{
    readonly items: readonly (IHistoryEntry & Record<string, unknown>)[]
    readonly next?: string
  }> {
    /** Index choice. */
    const { prefix, indexed } = this.#prefixOf(filter)
    /** Scanned entries. */
    const entries = await this.#kv.scan<unknown>(prefix, {
      ...(page.cursor === undefined ? {} : { after: prefix + page.cursor }),
      limit: page.limit * SCAN_FACTOR
    })
    /** Matched entries. */
    const items: (IHistoryEntry & Record<string, unknown>)[] = []
    /** Last consumed key. */
    let last: string | undefined
    for (const entry of entries) {
      last = entry.key
      /** Event behind the key. */
      const event = indexed
        ? await this.#kv.json<IVersionEvent>(entry.value as string)
        : (entry.value as IVersionEvent)
      if (event === undefined) continue
      /** Output entry. */
      const output = await this.entryOf(event)
      if (eventMatches(event, output.tags, filter)) items.push(output)
      if (items.length >= page.limit) break
    }
    /** Whether more keys may follow. */
    const more = items.length >= page.limit || entries.length >= page.limit * SCAN_FACTOR
    return more && last !== undefined ? { items, next: last.slice(prefix.length) } : { items }
  }
}
