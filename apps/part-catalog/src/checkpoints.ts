import { hashBytes, type IDraftContent } from '@migaia/part-contract'
import {
  formatVersionRef,
  parseVersionRef,
  type CheckpointOrigin,
  type IVersionNote
} from '@migaia/part-contract/commands'
import { contentFromSnapshot, snapshotOf } from './drafts.ts'
import { CatalogFailure, Code } from './failure.ts'
import { HistoryIndex } from './history-index.ts'
import type {
  ICheckpointRecord,
  IDraftRecord,
  IProjectCatalogState,
  IReleaseRecord,
  ISnapshotMeta,
  IStoredContent
} from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Content of a draft record (blueprints, modules, lock table). */
export function contentOf(draft: IStoredContent): IStoredContent {
  return { blueprints: draft.blueprints, modules: draft.modules, pins: draft.pins }
}

/** Content hash: `hashBytes` of the content's JSON text (fields in write order). */
export function contentHashOf(content: IStoredContent): Promise<string> {
  return hashBytes(new TextEncoder().encode(JSON.stringify(contentOf(content))))
}

/** Content as `diffDraftContent` compares it. */
export function diffContentOf(content: IStoredContent): IDraftContent {
  /** Blueprints by id. */
  const blueprints: Record<string, IDraftContent['blueprints'][string]> = {}
  for (const entry of content.blueprints) blueprints[entry.id] = entry.document
  /** Module sources (or built ids) by name. */
  const modules: Record<string, string> = {}
  for (const module of content.modules) modules[module.name] = module.source ?? module.built.id
  /** Locked revisions by material id. */
  const locks: Record<string, string> = {}
  for (const [id, entry] of Object.entries(content.pins)) locks[id] = entry.revision
  return { blueprints, modules, locks }
}

/** Resolution of a project version reference. */
export type IResolvedRef = {
  /** Canonical reference (labels resolve to their checkpoint, env refs to their release). */
  readonly ref: string
  readonly content: IStoredContent
  readonly checkpoint?: ICheckpointRecord
  readonly snapshot?: string
}

/** Input of one new checkpoint. */
export type ICheckpointInput = {
  readonly origin: CheckpointOrigin
  readonly content: IStoredContent
  readonly draftVersion: number
  readonly note: IVersionNote
  readonly label?: string
  readonly from?: string
}

/** Reads a counter value. */
async function count(kv: ICatalogKv, key: string): Promise<number> {
  return (await kv.json<number>(key)) ?? 0
}

/**
 * Checkpoints of one project inside one transaction: content blocks shared by identical content,
 * immutable records whose id hashes the record, reference counts, the save retention queue, labels
 * and the project timeline. Version references resolve only inside this project's prefix.
 */
export class Checkpoints {
  /** Transaction view. */
  readonly #kv: ICatalogKv
  /** Project prefix. */
  readonly #prefix: string
  /** Project timeline. */
  readonly history: HistoryIndex

  /** Binds to one project prefix. */
  constructor(kv: ICatalogKv, prefix: string) {
    this.#kv = kv
    this.#prefix = prefix
    this.history = new HistoryIndex(kv, prefix)
  }

  /** Stored checkpoint record, or undefined. */
  record(id: string): Promise<ICheckpointRecord | undefined> {
    return this.#kv.json<ICheckpointRecord>(StoreKey.p.checkpoint(this.#prefix, id))
  }

  /** Stored content block. */
  async content(hash: string): Promise<IStoredContent> {
    return (await this.#kv.json<IStoredContent>(
      StoreKey.p.content(this.#prefix, hash)
    )) as IStoredContent
  }

  /** Content hash of the checkpoint the draft was last recorded as, or undefined. */
  async latestHash(draft: IDraftRecord): Promise<string | undefined> {
    /** Parsed reference. */
    const ref =
      draft.latestCheckpoint === undefined ? undefined : parseVersionRef(draft.latestCheckpoint)
    if (ref?.type !== 'checkpoint') return undefined
    return (await this.record(ref.id))?.contentHash
  }

  /** Adds one to a checkpoint's reference count (snapshot sources and restore origins). */
  async reference(ref: string, delta: 1 | -1): Promise<void> {
    /** Parsed reference. */
    const parsed = parseVersionRef(ref)
    if (parsed?.type !== 'checkpoint') return
    /** Counter key. */
    const key = StoreKey.p.checkpointRef(this.#prefix, parsed.id)
    await this.#kv.put(key, (await count(this.#kv, key)) + delta)
  }

  /**
   * Writes one checkpoint: the content block (once per content), the record, its reference and
   * queue keys, the label (refused when taken) and the timeline event, all in this transaction.
   */
  async write(input: ICheckpointInput, now: string): Promise<ICheckpointRecord> {
    if (
      input.label !== undefined &&
      (await this.#kv.json(StoreKey.p.label(this.#prefix, input.label))) !== undefined
    )
      throw new CatalogFailure(Code.versionLabelTaken)
    /** Content hash. */
    const contentHash = await contentHashOf(input.content)
    /** Content reference counter key. */
    const contentRef = StoreKey.p.contentRef(this.#prefix, contentHash)
    /** Records pointing at the content so far. */
    const holders = await count(this.#kv, contentRef)
    if (holders === 0)
      await this.#kv.put(StoreKey.p.content(this.#prefix, contentHash), contentOf(input.content))
    await this.#kv.put(contentRef, holders + 1)
    /** Timeline counter. */
    const counter = await this.history.next(now)
    /** Record without id. */
    const body = {
      seq: counter.seq,
      origin: input.origin,
      ...(input.from === undefined ? {} : { from: input.from }),
      contentHash,
      draftVersion: input.draftVersion,
      note: { ...input.note, createdAt: counter.at },
      ...(input.label === undefined ? {} : { label: input.label }),
      createdAt: counter.at
    }
    /** Record. */
    const record: ICheckpointRecord = {
      // The project prefix is hashed with the record, so equal records of two projects (same
      // content, sequence and time) never share an id.
      id: await hashBytes(
        new TextEncoder().encode(JSON.stringify({ project: this.#prefix, ...body }))
      ),
      ...body
    }
    /** Reference. */
    const ref = formatVersionRef({ type: 'checkpoint', id: record.id })
    await this.#kv.put(StoreKey.p.checkpoint(this.#prefix, record.id), record)
    if (input.origin === 'save')
      await this.#kv.put(StoreKey.p.saveQueue(this.#prefix, counter.seq), record.id)
    if (input.label !== undefined)
      await this.#kv.put(StoreKey.p.label(this.#prefix, input.label), record.id)
    if (input.from !== undefined) await this.reference(input.from, 1)
    await this.history.append({
      seq: counter.seq,
      ref,
      kind: 'checkpoint',
      origin: input.origin,
      contentHash,
      ...(input.label === undefined ? {} : { label: input.label }),
      ...(input.from === undefined ? {} : { from: input.from }),
      note: record.note,
      at: counter.at
    })
    return record
  }

  /**
   * Resolves a project version reference inside this project. Missing, pruned and foreign
   * references are all `VERSION_NOT_FOUND`; an unpublished environment is `ENV_UNPUBLISHED`.
   */
  async resolve(text: string, state: IProjectCatalogState): Promise<IResolvedRef> {
    /** Parsed reference. */
    const ref = parseVersionRef(text)
    if (ref === undefined || ref.type === 'revision') throw new CatalogFailure(Code.versionNotFound)
    if (ref.type === 'checkpoint' || ref.type === 'label') {
      /** Checkpoint id. */
      const id =
        ref.type === 'checkpoint'
          ? ref.id
          : await this.#kv.json<string>(StoreKey.p.label(this.#prefix, ref.label))
      /** Record. */
      const record = id === undefined ? undefined : await this.record(id)
      if (record === undefined) throw new CatalogFailure(Code.versionNotFound)
      return {
        ref: formatVersionRef({ type: 'checkpoint', id: record.id }),
        content: await this.content(record.contentHash),
        checkpoint: record
      }
    }
    /** Snapshot hash of the reference. */
    let hash: string | undefined
    if (ref.type === 'snapshot') hash = ref.hash
    else if (ref.type === 'env') {
      hash = state.envs[ref.env]?.snapshot
      if (hash === undefined) throw new CatalogFailure(Code.envUnpublished)
    } else
      hash = (
        await this.#kv.json<IReleaseRecord>(StoreKey.p.env(this.#prefix, ref.env, ref.sequence))
      )?.snapshot
    if (hash === undefined || (await snapshotOf(this.#kv, this.#prefix, hash)) === undefined)
      throw new CatalogFailure(Code.versionNotFound)
    return this.#snapshotContent(hash)
  }

  /** Content of a snapshot: its source checkpoint's content, else its own blueprints. */
  async #snapshotContent(hash: string): Promise<IResolvedRef> {
    /** Snapshot record. */
    const meta = await this.#kv.json<ISnapshotMeta>(StoreKey.p.snapshotMeta(this.#prefix, hash))
    /** Source checkpoint, when assembled. */
    const source =
      meta?.fromCheckpoint === undefined ? undefined : parseVersionRef(meta.fromCheckpoint)
    /** Its record. */
    const record = source?.type === 'checkpoint' ? await this.record(source.id) : undefined
    /** Canonical snapshot reference. */
    const ref = formatVersionRef({ type: 'snapshot', hash })
    if (record !== undefined)
      return {
        ref,
        content: await this.content(record.contentHash),
        checkpoint: record,
        snapshot: hash
      }
    return { ref, content: await contentFromSnapshot(this.#kv, this.#prefix, hash), snapshot: hash }
  }

  /**
   * Retention: deletes the oldest `save` checkpoints beyond `keep` from the queue. Referenced ones
   * only leave the queue (kept for good); unreferenced ones lose their record, timeline event and
   * annotations, and their content block when no other record points at it. Linear in the entries
   * leaving the queue (the queue never holds more than `keep` plus the new ones).
   */
  async prune(keep: number): Promise<number> {
    /** Queue entries, oldest first. */
    const queue = await this.#kv.scan<string>(StoreKey.p.saveQueuePrefix(this.#prefix))
    /** Deleted records. */
    let deleted = 0
    for (const entry of queue.slice(0, Math.max(0, queue.length - keep))) {
      await this.#kv.remove(entry.key)
      /** Referenced count. */
      const refs = await count(this.#kv, StoreKey.p.checkpointRef(this.#prefix, entry.value))
      if (refs > 0) continue
      await this.#drop(entry.value)
      deleted += 1
    }
    return deleted
  }

  /** Deletes one unreferenced checkpoint record with its event and possibly its content. */
  async #drop(id: string): Promise<void> {
    /** Record. */
    const record = await this.record(id)
    if (record === undefined) return
    /** Reference. */
    const ref = formatVersionRef({ type: 'checkpoint', id })
    /** Timeline event. */
    const event = await this.history.eventOf(ref)
    if (event !== undefined) await this.history.remove(event)
    await this.#kv.remove(StoreKey.p.checkpoint(this.#prefix, id))
    await this.#kv.remove(StoreKey.p.checkpointRef(this.#prefix, id))
    if (record.from !== undefined) await this.reference(record.from, -1)
    /** Content counter key. */
    const contentRef = StoreKey.p.contentRef(this.#prefix, record.contentHash)
    /** Remaining holders. */
    const holders = (await count(this.#kv, contentRef)) - 1
    if (holders > 0) await this.#kv.put(contentRef, holders)
    else {
      await this.#kv.remove(contentRef)
      await this.#kv.remove(StoreKey.p.content(this.#prefix, record.contentHash))
    }
  }
}
