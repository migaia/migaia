/**
 * Stage 8 delivery data contracts: project tree versions, server-mode drafts, named checkpoints,
 * build artifacts, environment pointers, content hashing, safe path checks, and deterministic O(n)
 * tree & JSON document diffing.
 */
import { isRecord } from '../record.ts'
import type { IJsonPatchOperation } from '../types.ts'

/**
 * JSON Schema `pattern` of content hashes (`hashBytes` output): `sha256-` and 43 base64url
 * characters. Tree hashes, checkpoint ids, build artifact hashes, and revision ids use it.
 */
export const CONTENT_HASH_PATTERN = '^sha256-[A-Za-z0-9_-]{43}$'

/** Compiled content hash grammar. */
const CONTENT_HASH = new RegExp(CONTENT_HASH_PATTERN, 'u')

/** True when `text` matches the `sha256-<base64url>` content hash grammar. */
export function isContentHash(text: string): boolean {
  return CONTENT_HASH.test(text)
}

/** One safe path segment: letters, digits, `_`, `.`, `-`, never starting with `.` or `-`. */
const SAFE_PATH_SEGMENT = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/

/** TypeScript source extension check used by `isModuleName`. */
const MODULE_NAME_EXTENSION = /\.tsx?$/

/**
 * True when `path` is a safe relative project file path: `/`-separated non-empty segments, none of
 * `.` or `..`, no leading `/`, no backslashes.
 */
export function isSafeProjectPath(path: string): boolean {
  if (path.length === 0 || path.startsWith('/') || path.includes('\\')) return false
  for (const segment of path.split('/')) {
    if (segment === '' || segment === '.' || segment === '..' || !SAFE_PATH_SEGMENT.test(segment)) {
      return false
    }
  }
  return true
}

/**
 * True when `name` is a safe TypeScript module path ending in `.ts` or `.tsx`. Used to refuse path
 * traversal on project and material source files.
 */
export function isModuleName(name: string): boolean {
  return MODULE_NAME_EXTENSION.test(name) && isSafeProjectPath(name)
}

/** Encodes bytes as unpadded base64url in O(n) time. */
function base64Url(bytes: Uint8Array): string {
  /** Binary character chunks for base64 encoding. */
  const chars: string[] = []
  for (const byte of bytes) chars.push(String.fromCharCode(byte))
  return btoa(chars.join('')).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '')
}

/** Minimal runtime-neutral SubtleCrypto digest signature. */
type ISubtleDigest = {
  digest(algorithm: string, data: ArrayBuffer): Promise<ArrayBuffer>
}

/** SHA-256 content hash of `bytes` formatted as `sha256-<43 base64url chars>`. */
export async function hashBytes(bytes: Uint8Array): Promise<string> {
  /** Fresh ArrayBuffer copy guaranteeing a standalone `ArrayBuffer`. */
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  /** SubtleCrypto implementation on the active JS runtime. */
  const subtle = (globalThis as { readonly crypto?: { readonly subtle?: ISubtleDigest } }).crypto
    ?.subtle as ISubtleDigest
  /** Raw SHA-256 digest bytes. */
  const digest = await subtle.digest('SHA-256', copy.buffer)
  return `sha256-${base64Url(new Uint8Array(digest))}`
}

/** Lifecycle status of an isolated server build. */
export const BuildStatus = {
  queued: 'queued',
  running: 'running',
  succeeded: 'succeeded',
  failed: 'failed'
} as const

/** One build lifecycle status value. */
export type BuildStatus = keyof typeof BuildStatus

/** One file entry inside a stored project tree. */
export type IProjectTreeFile = {
  readonly path: string
  readonly hash: string
  readonly size: number
}

/** One immutable project tree version identified by its revision number and `treeHash`. */
export type IProjectVersion = {
  readonly rev: number
  readonly treeHash: string
  readonly files: readonly IProjectTreeFile[]
  readonly createdAt: string
  readonly reason?: string
}

/** Server-mode working tree draft edited by the visual studio prior to checkpointing or publishing. */
export type IProjectDraft = {
  readonly baseRev: number
  readonly treeHash: string
  readonly files: Readonly<Record<string, string>>
  readonly updatedAt: string
}

/** Named project version checkpoint referencing a specific project tree revision and `treeHash`. */
export type ICheckpointVersion = {
  readonly id: string
  readonly seq: number
  readonly label?: string
  readonly origin: string
  readonly rev: number
  readonly treeHash: string
  readonly createdAt: string
  readonly from?: string
}

/** Isolated server build artifact produced from a project tree revision. */
export type IBuildArtifact = {
  readonly buildId: string
  readonly rev: number
  readonly treeHash: string
  readonly artifactHash: string
  readonly status: BuildStatus
  readonly createdAt: string
  readonly finishedAt?: string
  readonly logs: readonly string[]
}

/** Environment pointer mapping one environment (`dev`, `staging`, `prod`) to a build artifact. */
export type IEnvironmentPointer = {
  readonly env: string
  readonly buildId: string
  readonly artifactHash: string
  readonly rev: number
  readonly updatedAt: string
  readonly publicRead: boolean
}

/** Release history entry recording a publish, promotion, or rollback of an environment pointer. */
export type IReleasePointer = {
  readonly env: string
  readonly sequence: number
  readonly buildId: string
  readonly artifactHash: string
  readonly rev: number
  readonly checkpointId?: string
  readonly publishedAt: string
}

/** Status of one file path in a two-way project tree diff. */
export const TreeDiffStatus = {
  added: 'added',
  removed: 'removed',
  modified: 'modified'
} as const

/** One file diff status. */
export type TreeDiffStatus = keyof typeof TreeDiffStatus

/** Single file difference produced by `diffProjectTrees`. */
export type ITreeDiffEntry = {
  readonly path: string
  readonly status: TreeDiffStatus
  readonly beforeHash?: string
  readonly afterHash?: string
}

/** Result of comparing two project file trees (`path -> contentHash`). */
export type ITreeDiff = {
  readonly added: readonly string[]
  readonly removed: readonly string[]
  readonly modified: readonly string[]
  readonly entries: readonly ITreeDiffEntry[]
  /** Exact number of key/entry comparisons performed (deterministic O(n) work counter). */
  readonly workCount: number
}

/** Optional observer hooks for deterministic complexity accounting. */
export type IDiffOptions = {
  readonly onStep?: () => void
}

/** Escapes one JSON Pointer path segment per RFC 6901. */
function escapePointerSegment(segment: string): string {
  return segment.replaceAll('~', '~0').replaceAll('/', '~1')
}

/** Mutable accumulator threaded through recursive JSON document diffing. */
type IJsonDiffState = {
  readonly ops: IJsonPatchOperation[]
  readonly onStep?: () => void
  workCount: number
}

/** Records one unit of comparison work. */
function recordWork(state: IJsonDiffState): void {
  state.workCount += 1
  state.onStep?.()
}

/** Recursively diffs two JSON values into `add`/`remove`/`replace` patch ops in O(n) time. */
function diffJsonValue(before: unknown, after: unknown, path: string, state: IJsonDiffState): void {
  recordWork(state)
  if (Object.is(before, after)) return
  if (Array.isArray(before) && Array.isArray(after)) {
    diffJsonArray(before, after, path, state)
    return
  }
  if (isRecord(before) && isRecord(after)) {
    diffJsonObject(before, after, path, state)
    return
  }
  state.ops.push({ op: 'replace', path, value: after })
}

/** Diffs two arrays by position in O(max(|before|, |after|)) time. */
function diffJsonArray(
  before: readonly unknown[],
  after: readonly unknown[],
  path: string,
  state: IJsonDiffState
): void {
  /** Shared prefix length. */
  const common = Math.min(before.length, after.length)
  for (let i = 0; i < common; i += 1) {
    diffJsonValue(before[i], after[i], `${path}/${i}`, state)
  }
  for (let i = before.length - 1; i >= common; i -= 1) {
    recordWork(state)
    state.ops.push({ op: 'remove', path: `${path}/${i}` })
  }
  for (let i = common; i < after.length; i += 1) {
    recordWork(state)
    state.ops.push({ op: 'add', path: `${path}/${i}`, value: after[i] })
  }
}

/** Diffs two plain JSON objects by key in O(|before| + |after|) time. */
function diffJsonObject(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
  path: string,
  state: IJsonDiffState
): void {
  for (const [key, value] of Object.entries(before)) {
    /** Escaped JSON Pointer path for `key`. */
    const child = `${path}/${escapePointerSegment(key)}`
    if (!Object.hasOwn(after, key)) {
      recordWork(state)
      state.ops.push({ op: 'remove', path: child })
    } else {
      diffJsonValue(value, after[key], child, state)
    }
  }
  for (const [key, value] of Object.entries(after)) {
    if (!Object.hasOwn(before, key)) {
      recordWork(state)
      state.ops.push({ op: 'add', path: `${path}/${escapePointerSegment(key)}`, value })
    }
  }
}

/** Result of `diffJsonDocument`: JSON Patch operations plus deterministic `workCount`. */
export type IJsonDocumentDiff = {
  readonly ops: readonly IJsonPatchOperation[]
  readonly workCount: number
}

/**
 * Produces a JSON Patch (`add`/`remove`/`replace`) turning `before` into `after` in linear time
 * without mutating either input, reporting exact visited-node `workCount`.
 */
export function diffJsonDocument(
  before: unknown,
  after: unknown,
  options?: IDiffOptions
): IJsonDocumentDiff {
  /** Mutable diff state. */
  const state: IJsonDiffState = { ops: [], onStep: options?.onStep, workCount: 0 }
  diffJsonValue(before, after, '', state)
  return { ops: state.ops, workCount: state.workCount }
}

/**
 * Compares two project file hash maps (`path -> contentHash`) in O(|before| + |after|) time,
 * reporting added, removed, and modified paths plus exact `workCount`.
 */
export function diffProjectTrees(
  before: Readonly<Record<string, string>>,
  after: Readonly<Record<string, string>>,
  options?: IDiffOptions
): ITreeDiff {
  /** Added file paths. */
  const added: string[] = []
  /** Removed file paths. */
  const removed: string[] = []
  /** Modified file paths. */
  const modified: string[] = []
  /** Ordered diff entries. */
  const entries: ITreeDiffEntry[] = []
  /** Deterministic comparison counter. */
  let workCount = 0

  for (const [path, beforeHash] of Object.entries(before)) {
    workCount += 1
    options?.onStep?.()
    if (!Object.hasOwn(after, path)) {
      removed.push(path)
      entries.push({ path, status: TreeDiffStatus.removed, beforeHash })
    } else if (after[path] !== beforeHash) {
      modified.push(path)
      entries.push({ path, status: TreeDiffStatus.modified, beforeHash, afterHash: after[path] })
    }
  }
  for (const [path, afterHash] of Object.entries(after)) {
    workCount += 1
    options?.onStep?.()
    if (!Object.hasOwn(before, path)) {
      added.push(path)
      entries.push({ path, status: TreeDiffStatus.added, afterHash })
    }
  }

  return { added, removed, modified, entries, workCount }
}
