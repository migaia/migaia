import { hashBytes } from '@migaia/part-contract'
import {
  formatVersionRef,
  parseVersionRef,
  type CheckpointOrigin,
  type IVersionNote
} from '@migaia/part-contract/commands'
import { treeContentHash } from './drafts.ts'
import { CatalogFailure, Code } from './failure.ts'
import { HistoryIndex } from './history-index.ts'
import type {
  ICheckpointRecord,
  IDraftRecord,
  IProjectCatalogState,
  IReleaseRecord,
  IStoredContent
} from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

/** Extracts the stored tree content from a draft or content block. */
export function contentOf(draft: IStoredContent): IStoredContent {
  return { rev: draft.rev, treeHash: draft.treeHash, files: draft.files }
}

/** Content hash of a stored project tree content block. */
export function contentHashOf(content: IStoredContent): Promise<string> {
  return content.treeHash.length > 0
    ? Promise.resolve(content.treeHash)
    : treeContentHash(content.files)
}

/** Resolution of a project version reference (`checkpoint:`, `label:`, `tree:`, `env:`, `release:`). */
export type IResolvedRef = {
  readonly ref: string
  readonly content: IStoredContent
  readonly checkpoint?: ICheckpointRecord
  readonly buildId?: string
  readonly artifactHash?: string
  readonly rev: number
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

/** Reads a numeric counter value. */
async function count(kv: ICatalogKv, key: string): Promise<number> {
  return (await kv.json<number>(key)) ?? 0
}

/**
 * Named project version checkpoints inside one transaction: deduplicated project-tree content
 * blocks, immutable checkpoint records, labels, and the project timeline.
 */
export class Checkpoints {
  /** Transaction view. */
  readonly #kv: ICatalogKv
  /** Project key prefix. */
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
    return (
      (await this.#kv.json<IStoredContent>(StoreKey.p.content(this.#prefix, hash))) ?? {
        rev: 0,
        treeHash: hash,
        files: {}
      }
    )
  }

  /** Content hash of the checkpoint the draft was last recorded as, or undefined. */
  async latestHash(draft: IDraftRecord): Promise<string | undefined> {
    const ref =
      draft.latestCheckpoint === undefined ? undefined : parseVersionRef(draft.latestCheckpoint)
    if (ref?.type !== 'checkpoint') return undefined
    return (await this.record(ref.id))?.contentHash
  }

  /** Adds `delta` to a checkpoint's reference count. */
  async reference(ref: string, delta: 1 | -1): Promise<void> {
    const parsed = parseVersionRef(ref)
    if (parsed?.type !== 'checkpoint') return
    const key = StoreKey.p.checkpointRef(this.#prefix, parsed.id)
    await this.#kv.put(key, (await count(this.#kv, key)) + delta)
  }

  /** Writes one named or automatic checkpoint and appends it to the project timeline. */
  async write(input: ICheckpointInput, now: string): Promise<ICheckpointRecord> {
    if (
      input.label !== undefined &&
      (await this.#kv.json(StoreKey.p.label(this.#prefix, input.label))) !== undefined
    ) {
      throw new CatalogFailure(Code.versionLabelTaken)
    }
    const contentHash = await contentHashOf(input.content)
    const contentRef = StoreKey.p.contentRef(this.#prefix, contentHash)
    const holders = await count(this.#kv, contentRef)
    if (holders === 0) {
      await this.#kv.put(StoreKey.p.content(this.#prefix, contentHash), contentOf(input.content))
    }
    await this.#kv.put(contentRef, holders + 1)
    const counter = await this.history.next(now)
    const body = {
      seq: counter.seq,
      origin: input.origin,
      ...(input.from === undefined ? {} : { from: input.from }),
      contentHash,
      rev: input.content.rev,
      draftVersion: input.draftVersion,
      note: { ...input.note, createdAt: counter.at },
      ...(input.label === undefined ? {} : { label: input.label }),
      createdAt: counter.at
    }
    const record: ICheckpointRecord = {
      id: await hashBytes(
        new TextEncoder().encode(JSON.stringify({ project: this.#prefix, ...body }))
      ),
      ...body
    }
    const ref = formatVersionRef({ type: 'checkpoint', id: record.id })
    await this.#kv.put(StoreKey.p.checkpoint(this.#prefix, record.id), record)
    if (input.origin === 'save') {
      await this.#kv.put(StoreKey.p.saveQueue(this.#prefix, counter.seq), record.id)
    }
    if (input.label !== undefined) {
      await this.#kv.put(StoreKey.p.label(this.#prefix, input.label), record.id)
    }
    if (input.from !== undefined) await this.reference(input.from, 1)
    await this.history.append({
      seq: counter.seq,
      ref,
      kind: 'checkpoint',
      origin: input.origin,
      contentHash,
      rev: record.rev,
      ...(input.label === undefined ? {} : { label: input.label }),
      ...(input.from === undefined ? {} : { from: input.from }),
      note: record.note,
      at: counter.at
    })
    return record
  }

  /** Resolves a project version reference inside this project. */
  async resolve(text: string, state: IProjectCatalogState): Promise<IResolvedRef> {
    const ref = parseVersionRef(text)
    if (ref === undefined || ref.type === 'revision') throw new CatalogFailure(Code.versionNotFound)
    if (ref.type === 'checkpoint' || ref.type === 'label') {
      const id =
        ref.type === 'checkpoint'
          ? ref.id
          : await this.#kv.json<string>(StoreKey.p.label(this.#prefix, ref.label))
      const record = id === undefined ? undefined : await this.record(id)
      if (record === undefined) throw new CatalogFailure(Code.versionNotFound)
      return {
        ref: formatVersionRef({ type: 'checkpoint', id: record.id }),
        content: await this.content(record.contentHash),
        checkpoint: record,
        rev: record.rev
      }
    }
    if (ref.type === 'tree') {
      const stored = await this.#kv.json<IStoredContent>(StoreKey.p.content(this.#prefix, ref.hash))
      if (stored === undefined) throw new CatalogFailure(Code.versionNotFound)
      return { ref: text, content: stored, rev: stored.rev }
    }
    const release =
      ref.type === 'env'
        ? await this.#envRelease(ref.env, state)
        : await this.#kv.json<IReleaseRecord>(StoreKey.p.env(this.#prefix, ref.env, ref.sequence))
    if (release === undefined) {
      throw new CatalogFailure(ref.type === 'env' ? Code.envUnpublished : Code.versionNotFound)
    }
    const resolved = await this.resolve(release.ref, state)
    return {
      ref: formatVersionRef({ type: 'release', env: ref.env, sequence: release.sequence }),
      content: resolved.content,
      buildId: release.buildId,
      artifactHash: release.artifactHash,
      rev: release.rev
    }
  }

  /** Current release record of an environment, or undefined when unpublished. */
  async #envRelease(
    env: keyof IProjectCatalogState['envs'],
    state: IProjectCatalogState
  ): Promise<IReleaseRecord | undefined> {
    const pointer = state.envs[env]
    if (pointer === undefined) return undefined
    return this.#kv.json<IReleaseRecord>(StoreKey.p.env(this.#prefix, env, pointer.seq))
  }

  /** Prunes unreferenced automatic save checkpoints beyond `retain`. */
  async prune(retain: number): Promise<number> {
    const queue = await this.#kv.scan<string>(StoreKey.p.saveQueuePrefix(this.#prefix))
    if (queue.length <= retain) return 0
    let removed = 0
    for (const entry of queue.slice(0, queue.length - retain)) {
      const id = entry.value
      if ((await count(this.#kv, StoreKey.p.checkpointRef(this.#prefix, id))) > 0) continue
      const record = await this.record(id)
      if (record === undefined || record.label !== undefined) continue
      const ref = formatVersionRef({ type: 'checkpoint', id })
      const event = await this.history.eventOf(ref)
      if (event !== undefined) await this.history.remove(event)
      await this.#kv.remove(entry.key)
      await this.#kv.remove(StoreKey.p.checkpoint(this.#prefix, id))
      removed += 1
    }
    return removed
  }
}
