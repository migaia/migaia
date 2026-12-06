/**
 * Server-mode working tree draft helpers: creation, content hashing, applying file changes, and
 * deterministic O(n) tree diffing.
 */
import {
  diffProjectTrees,
  hashBytes,
  isSafeProjectPath,
  type IProjectTreeFile,
  type ITreeDiff
} from '@migaia/part-contract'
import type { ITreeChangeInput, ITreeChangeResult } from '@migaia/part-contract/commands'
import { CatalogFailure, Code } from './failure.ts'
import type { IDraftRecord, IStoredContent } from './records.ts'
import type { ICatalogKv } from './store.ts'
import { StoreKey } from './text.ts'

export type { IDraftConflict } from './records.ts'

/** UTF-8 encoder shared by tree hashing helpers. */
const ENCODER = new TextEncoder()

/** Empty working tree draft of a newly created project. */
export function emptyDraft(): IDraftRecord {
  return { version: 0, baseRev: 0, treeHash: '', files: {}, conflicts: [] }
}

/** Computes a deterministic content hash over all `(path, content)` pairs in `files`. */
export async function treeContentHash(files: Readonly<Record<string, string>>): Promise<string> {
  /** Deterministic insertion-ordered entries hashed into one digest. */
  const entries = Object.entries(files)
  /** JSON-encoded canonical representation. */
  const payload = JSON.stringify(entries)
  return hashBytes(ENCODER.encode(payload))
}

/** Loads the current server-mode draft for `prefix`, returning an empty draft if absent. */
export async function loadDraft(kv: ICatalogKv, prefix: string): Promise<IDraftRecord> {
  return (await kv.json<IDraftRecord>(StoreKey.p.draft(prefix))) ?? emptyDraft()
}

/** Converts a `path -> content` file map into `IProjectTreeFile[]` metadata entries. */
export async function toTreeFileList(
  files: Readonly<Record<string, string>>
): Promise<readonly IProjectTreeFile[]> {
  /** Collected file entries. */
  const list: IProjectTreeFile[] = []
  for (const [path, content] of Object.entries(files)) {
    const bytes = ENCODER.encode(content)
    list.push({ path, hash: await hashBytes(bytes), size: bytes.byteLength })
  }
  return list
}

/** Applies a batch of file updates/deletions to `draft` in O(n) time, validating every path. */
export async function applyDraftChanges(
  draft: IDraftRecord,
  changes: readonly ITreeChangeInput[]
): Promise<{ readonly draft: IDraftRecord; readonly result: ITreeChangeResult }> {
  /** Next mutable file map cloned from `draft.files`. */
  const nextFiles: Record<string, string> = { ...draft.files }
  /** Paths created or updated in this save. */
  const changed: string[] = []
  /** Paths deleted in this save. */
  const removed: string[] = []

  for (const change of changes) {
    if (!isSafeProjectPath(change.path)) {
      throw new CatalogFailure(Code.commandInputInvalid, {
        extra: { issues: [{ path: 'path', message: `invalid project path "${change.path}"` }] }
      })
    }
    if (change.remove === true) {
      if (Object.hasOwn(nextFiles, change.path)) {
        delete nextFiles[change.path]
        removed.push(change.path)
      }
      continue
    }
    nextFiles[change.path] = change.content ?? ''
    changed.push(change.path)
  }

  /** Next revision and content hash. */
  const nextRev = draft.baseRev + 1
  const nextHash = await treeContentHash(nextFiles)
  /** Next draft record with bumped version. */
  const nextDraft: IDraftRecord = {
    ...draft,
    version: draft.version + 1,
    baseRev: nextRev,
    treeHash: nextHash,
    files: nextFiles
  }
  return {
    draft: nextDraft,
    result: { ok: true, rev: nextRev, treeHash: nextHash, changed, removed }
  }
}

/** Computes a deterministic O(n) `ITreeDiff` between two stored project contents. */
export async function diffStoredContents(
  before: IStoredContent,
  after: IStoredContent
): Promise<ITreeDiff> {
  /** Hash map of `before.files`. */
  const beforeHashes: Record<string, string> = {}
  for (const [path, text] of Object.entries(before.files)) {
    beforeHashes[path] = await hashBytes(ENCODER.encode(text))
  }
  /** Hash map of `after.files`. */
  const afterHashes: Record<string, string> = {}
  for (const [path, text] of Object.entries(after.files)) {
    afterHashes[path] = await hashBytes(ENCODER.encode(text))
  }
  return diffProjectTrees(beforeHashes, afterHashes)
}
