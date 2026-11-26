/**
 * Project and library source tree storage.
 *
 * Stores content-addressed blobs and monotonic revision records under the project's tenant-scoped
 * key prefix (`<prefix>/tree/...`). Supports incremental `GET /tree?since=<rev>`, optimistic `PUT
 * /tree` with `409 PROJECT_REVISION_CONFLICT`, and revision history listing.
 */
import { CatalogFailure, Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'

/** One file entry tracked inside a project source tree. */
export type ITreeFileEntry = {
  readonly path: string
  readonly hash: string
  readonly size: number
}

/** Stored head state of a project source tree (`<prefix>/tree/head`). */
export type IProjectTreeHead = {
  readonly rev: number
  readonly files: Readonly<Record<string, ITreeFileEntry>>
  readonly updatedAt: string
}

/** Stored per-revision delta record (`<prefix>/tree/rev/<padded>`). */
export type ITreeRevisionDelta = {
  readonly rev: number
  readonly changed: readonly string[]
  readonly deleted: readonly string[]
  readonly actor: string
  readonly at: string
  readonly reason?: string
}

/** Response returned by `getTree`. */
export type ITreePullResult = {
  readonly rev: number
  readonly files: readonly ITreeFileEntry[]
  readonly deleted: readonly string[]
}

/** One file upload item in `putTree`. */
export type ITreeChangeInput = {
  readonly path: string
  readonly bytes: Uint8Array
  readonly hash?: string
}

/** Input accepted by `putTree`. */
export type ITreePushInput = {
  readonly base: number
  readonly changes: readonly ITreeChangeInput[]
  readonly deletes?: readonly string[]
  readonly actor: string
  readonly now: string
  readonly reason?: string
}

/** Outcome of a committed `putTree`. */
export type ITreePushResult = {
  readonly rev: number
  readonly changed: readonly string[]
  readonly deleted: readonly string[]
}

/** Computes a lowercase hex SHA-256 digest of `bytes`. */
export function sha256Bytes(bytes: Uint8Array): string {
  /** Streaming SHA-256 hasher. */
  const hasher = new Bun.CryptoHasher('sha256')
  hasher.update(bytes)
  return hasher.digest('hex')
}

/** Normalizes and validates a relative POSIX tree path (rejects traversal or absolute paths). */
export function normalizeTreePath(raw: string): string {
  /** Normalized slash path. */
  const clean = raw.replaceAll('\\', '/').replace(/^\.\//, '')
  if (
    clean.length === 0 ||
    clean.startsWith('/') ||
    clean.includes('\0') ||
    clean.split('/').some((seg) => seg === '' || seg === '.' || seg === '..')
  ) {
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: { issues: [{ path: 'path', message: `invalid tree path "${raw}"` }] }
    })
  }
  return clean
}

/** Pads a revision integer for lexicographic prefix scans. */
function padRev(rev: number): string {
  return String(rev).padStart(12, '0')
}

/** Key helpers scoped strictly under `<projectPrefix>/tree/`. */
export const TreeKey = {
  head: (prefix: string): string => `${prefix}/tree/head`,
  revPrefix: (prefix: string): string => `${prefix}/tree/rev/`,
  rev: (prefix: string, rev: number): string => `${prefix}/tree/rev/${padRev(rev)}`,
  blob: (prefix: string, hash: string): string => `${prefix}/tree/blob/${hash}`
} as const

/** Empty initial tree head for a newly created project. */
export function emptyTreeHead(): IProjectTreeHead {
  return { rev: 0, files: {}, updatedAt: new Date(0).toISOString() }
}

/** Project source tree store operating on an `ICatalogKv` (either direct or inside a transaction). */
export class ProjectTreeStore {
  /** Reads the current head state of `<prefix>`, or an empty rev-0 tree if none exists yet. */
  async readHead(kv: ICatalogKv, prefix: string): Promise<IProjectTreeHead> {
    return (await kv.json<IProjectTreeHead>(TreeKey.head(prefix))) ?? emptyTreeHead()
  }

  /** Reads one content-addressed blob by SHA-256 hash. */
  async readBlob(kv: ICatalogKv, prefix: string, hash: string): Promise<Uint8Array | null> {
    return kv.bytes(TreeKey.blob(prefix, hash))
  }

  /** Lists committed revision deltas in ascending revision order. */
  async listRevisions(kv: ICatalogKv, prefix: string): Promise<readonly ITreeRevisionDelta[]> {
    /** Stored revision delta entries. */
    const rows = await kv.scan<ITreeRevisionDelta>(TreeKey.revPrefix(prefix))
    return rows.map((row) => row.value)
  }

  /**
   * Lists project tree entries; when `since` is supplied, returns only files changed or deleted
   * strictly after `since` in linear time over the delta window.
   */
  async getTree(kv: ICatalogKv, prefix: string, since?: number): Promise<ITreePullResult> {
    /** Current tree head. */
    const head = await this.readHead(kv, prefix)
    if (since === undefined || since <= 0) {
      return {
        rev: head.rev,
        files: Object.values(head.files),
        deleted: []
      }
    }
    if (since >= head.rev) {
      return { rev: head.rev, files: [], deleted: [] }
    }
    /** Revision deltas strictly after `since`. */
    const deltas = await kv.scan<ITreeRevisionDelta>(TreeKey.revPrefix(prefix), {
      after: TreeKey.rev(prefix, since)
    })
    /** Paths touched since `since`. */
    const changedSet = new Set<string>()
    /** Paths deleted since `since`. */
    const deletedSet = new Set<string>()
    for (const entry of deltas) {
      for (const path of entry.value.changed) {
        changedSet.add(path)
        deletedSet.delete(path)
      }
      for (const path of entry.value.deleted) {
        changedSet.delete(path)
        deletedSet.add(path)
      }
    }
    /** Current file entries for every still-present changed path. */
    const files: ITreeFileEntry[] = []
    for (const path of changedSet) {
      /** File entry at head. */
      const item = head.files[path]
      if (item !== undefined) files.push(item)
    }
    return { rev: head.rev, files, deleted: [...deletedSet] }
  }

  /**
   * Commits file changes & deletions against `base`, throwing `409 PROJECT_REVISION_CONFLICT` with
   * conflicting paths when `base !== current.rev`.
   */
  async putTree(kv: ICatalogKv, prefix: string, input: ITreePushInput): Promise<ITreePushResult> {
    /** Current head before applying this push. */
    const head = await this.readHead(kv, prefix)
    if (input.base !== head.rev) {
      /** Paths touched since `input.base` to aid client conflict display. */
      const since = await this.getTree(kv, prefix, input.base)
      /** Server-side changed/deleted paths. */
      const serverTouched = new Set([...since.files.map((file) => file.path), ...since.deleted])
      /** Client-side paths requested in this push. */
      const clientPaths = [
        ...input.changes.map((change) => normalizeTreePath(change.path)),
        ...(input.deletes ?? []).map((path) => normalizeTreePath(path))
      ]
      /** Overlapping paths (or all client paths when `base > head.rev`). */
      const conflicts =
        input.base > head.rev ? clientPaths : clientPaths.filter((path) => serverTouched.has(path))
      throw new CatalogFailure(Code.projectRevisionConflict, {
        extra: { currentRev: head.rev, base: input.base, conflicts }
      })
    }

    /** Next mutable file map cloned from head. */
    const nextFiles: Record<string, ITreeFileEntry> = { ...head.files }
    /** Paths written in this revision. */
    const changed: string[] = []
    /** Paths deleted in this revision. */
    const deleted: string[] = []

    for (const change of input.changes) {
      /** Safe relative path. */
      const path = normalizeTreePath(change.path)
      /** Verified SHA-256 content hash. */
      const hash = sha256Bytes(change.bytes)
      if (change.hash !== undefined && change.hash !== hash) {
        throw new CatalogFailure(Code.contentHashMismatch, {
          extra: { path, expected: change.hash, actual: hash }
        })
      }
      await kv.putBytes(TreeKey.blob(prefix, hash), change.bytes)
      nextFiles[path] = { path, hash, size: change.bytes.byteLength }
      changed.push(path)
    }

    for (const rawDelete of input.deletes ?? []) {
      /** Safe relative path to delete. */
      const path = normalizeTreePath(rawDelete)
      if (Object.hasOwn(nextFiles, path)) {
        delete nextFiles[path]
        deleted.push(path)
      }
    }

    /** Next monotonic revision number. */
    const nextRev = head.rev + 1
    await kv.put(TreeKey.head(prefix), {
      rev: nextRev,
      files: nextFiles,
      updatedAt: input.now
    } satisfies IProjectTreeHead)
    await kv.put(TreeKey.rev(prefix, nextRev), {
      rev: nextRev,
      changed,
      deleted,
      actor: input.actor,
      at: input.now,
      ...(input.reason === undefined ? {} : { reason: input.reason })
    } satisfies ITreeRevisionDelta)

    return { rev: nextRev, changed, deleted }
  }
}
