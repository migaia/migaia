/**
 * Bidirectional project & library sync:
 *
 * - Upward `part.project.json` detection (`PROJECT_DIR_REQUIRED` when absent)
 * - Structured 3-way JSON metadata merge + explicit TS conflict reporting
 * - Pre-push local `PartHost` (`scan` + `graph` + `check`) gate blocking errors even with `--force`
 * - Metadata authority modes (`files` writes local files; `server` saves to catalog tree)
 * - `pull` (including `--upstream` and `--update-libs` for `part.libs.lock.json`), `push` (including
 *   `--dry-run` and partial paths), `publish`, `promote`, and `rollback`.
 */
import { createHash } from 'node:crypto'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, relative, resolve } from 'node:path'
import {
  buildGraph,
  checkProject,
  editOptionsFor,
  executeEditCommand,
  scanProject,
  type IFinding
} from '@migaia/part-host'
import { createPartCliError, PartCliText } from '../errors.ts'
import { PartCliErrorCode } from '../error-code.ts'

/** Project manifest read from `part.project.json`. */
export type IProjectManifest = {
  readonly org: string
  readonly project: string
  readonly workspace?: string
  readonly title?: string
  readonly metadataMode?: 'files' | 'server'
  readonly upstream?: {
    readonly org?: string
    readonly workspace?: string
    readonly project: string
    readonly rev: number
  }
}

/** Discovered local project root and parsed manifest. */
export type ILocatedProject = {
  readonly root: string
  readonly manifest: IProjectManifest
}

/** One file entry returned by the sync transport. */
export type IRemoteTreeEntry = {
  readonly path: string
  readonly hash: string
  readonly size: number
}

/** Remote tree pull response. */
export type IRemotePullResponse = {
  readonly rev: number
  readonly files: readonly IRemoteTreeEntry[]
  readonly deleted: readonly string[]
}

/** Remote push result (either committed or 409 conflict). */
export type IRemotePushResponse =
  | {
      readonly ok: true
      readonly rev: number
      readonly changed: readonly string[]
      readonly deleted: readonly string[]
    }
  | {
      readonly ok: false
      readonly code: 'PROJECT_REVISION_CONFLICT'
      readonly currentRev: number
      readonly conflicts: readonly string[]
    }

/** Transport interface decoupling CLI sync logic from HTTP/test doubles. */
export type ISyncTransport = {
  getTree(
    project: IProjectManifest,
    since?: number,
    upstream?: boolean
  ): Promise<IRemotePullResponse>
  getBlob(project: IProjectManifest, hash: string, upstream?: boolean): Promise<Uint8Array>
  putTree(
    project: IProjectManifest,
    input: {
      readonly base: number
      readonly changes: readonly {
        readonly path: string
        readonly hash: string
        readonly bytes: Uint8Array
      }[]
      readonly deletes: readonly string[]
    }
  ): Promise<IRemotePushResponse>
  resolveLibraryLatest?(libId: string): Promise<number | undefined>
  publishEnv?(
    project: IProjectManifest,
    env: string,
    rev: number
  ): Promise<{ readonly buildId: string; readonly artifactHash: string }>
  promoteEnv?(
    project: IProjectManifest,
    fromEnv: string,
    toEnv: string
  ): Promise<{ readonly buildId: string; readonly artifactHash: string }>
  rollbackEnv?(
    project: IProjectManifest,
    env: string
  ): Promise<{ readonly buildId: string; readonly artifactHash: string }>
}

/** Local sync tracking state saved at `.partom-sync/state.json`. */
type ILocalSyncState = {
  readonly rev: number
  readonly files: Readonly<Record<string, { readonly hash: string; readonly text?: string }>>
}

/** Result of structured 3-way JSON merge. */
export type IJsonMergeResult = {
  readonly merged: unknown
  readonly conflicts: readonly string[]
}

/** Directories excluded from local project tree synchronization. */
const IGNORED_DIRS: ReadonlySet<string> = new Set([
  '.git',
  '.generated',
  '.partom',
  '.partom-sync',
  '.partom-tmp',
  'node_modules',
  'dist'
])

/** Computes lowercase SHA-256 hex digest of `bytes`. */
export function hashBytesHex(bytes: Uint8Array): string {
  return createHash('sha256').update(bytes).digest('hex')
}

/** Creates a coded CLI sync error (`source: 'part.catalog'`, `code`). */
function syncError(code: string, message: string): Error & { readonly code: string } {
  /** Native Error decorated with canonical error code. */
  const error = new Error(message) as Error & { code: string; source: string }
  error.code = code
  error.source = 'part.catalog'
  return error
}

/**
 * Walks upward from `startDir` looking for `part.project.json`. Throws `PROJECT_DIR_REQUIRED` when
 * none is found.
 */
export function findProjectDir(startDir: string): ILocatedProject {
  /** Current directory cursor. */
  let current = resolve(startDir)
  while (true) {
    /** Candidate manifest file. */
    const candidate = join(current, 'part.project.json')
    if (existsSync(candidate)) {
      /** Parsed manifest JSON. */
      const manifest = JSON.parse(readFileSync(candidate, 'utf8')) as IProjectManifest
      return { root: current, manifest }
    }
    /** Parent directory. */
    const parent = dirname(current)
    if (parent === current) {
      throw syncError(
        'PROJECT_DIR_REQUIRED',
        `part.project.json not found in "${startDir}" or any parent directory`
      )
    }
    current = parent
  }
}

/** True when `value` is a plain JSON object (non-null, non-array). */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Recursive structured 3-way JSON merge collecting conflicting pointer paths. */
function mergeValues(
  base: unknown,
  local: unknown,
  remote: unknown,
  path: string,
  conflicts: string[]
): unknown {
  /** Stable JSON representations for equality checks. */
  const baseKey = JSON.stringify(base)
  const localKey = JSON.stringify(local)
  const remoteKey = JSON.stringify(remote)
  if (localKey === remoteKey) return local
  if (localKey === baseKey) return remote
  if (remoteKey === baseKey) return local

  if (isRecord(base) && isRecord(local) && isRecord(remote)) {
    /** Union of all keys across base, local, and remote. */
    const keys = new Set([...Object.keys(base), ...Object.keys(local), ...Object.keys(remote)])
    /** Merged object output. */
    const out: Record<string, unknown> = {}
    for (const key of keys) {
      /** Merged child value. */
      const child = mergeValues(base[key], local[key], remote[key], `${path}/${key}`, conflicts)
      if (child !== undefined) out[key] = child
    }
    return out
  }

  conflicts.push(path || '/')
  return local
}

/** Structured 3-way merge for metadata JSON documents. */
export function mergeJsonThreeWay(
  base: unknown,
  local: unknown,
  remote: unknown
): IJsonMergeResult {
  /** Accumulated conflict JSON pointers. */
  const conflicts: string[] = []
  /** Merged result. */
  const merged = mergeValues(base, local, remote, '', conflicts)
  return { merged, conflicts }
}

/** Recursively collects project files into `out` skipping ignored directories. */
function walkFiles(root: string, dir: string, out: Map<string, Uint8Array>): void {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue
      walkFiles(root, join(dir, entry.name), out)
      continue
    }
    if (!entry.isFile()) continue
    /** Absolute file path. */
    const abs = join(dir, entry.name)
    /** POSIX relative path. */
    const rel = relative(root, abs).replaceAll('\\', '/')
    out.set(rel, readFileSync(abs))
  }
}

/** Reads local sync state from `.partom-sync/state.json`. */
function readSyncState(root: string): ILocalSyncState {
  /** State file path. */
  const file = join(root, '.partom-sync', 'state.json')
  if (!existsSync(file)) return { rev: 0, files: {} }
  return JSON.parse(readFileSync(file, 'utf8')) as ILocalSyncState
}

/** Persists local sync state to `.partom-sync/state.json`. */
function writeSyncState(root: string, state: ILocalSyncState): void {
  /** State directory. */
  const dir = join(root, '.partom-sync')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'state.json'), `${JSON.stringify(state, null, 2)}\n`)
}

/** Outcome of `syncPull`. */
export type ISyncPullResult = {
  readonly rev: number
  readonly updated: readonly string[]
  readonly merged: readonly string[]
  readonly deleted: readonly string[]
  readonly conflicts: readonly string[]
  readonly updatedLibs: readonly string[]
}

/** Pulls remote changes (or `--upstream` changes) into the local project directory. */
export async function syncPull(options: {
  readonly cwd: string
  readonly transport: ISyncTransport
  readonly upstream?: boolean
  readonly updateLibs?: boolean
}): Promise<ISyncPullResult> {
  /** Located project root and manifest. */
  const { root, manifest } = findProjectDir(options.cwd)
  /** Local tracking state. */
  const state = readSyncState(root)
  /** Remote pull delta or full tree. */
  const remote = await options.transport.getTree(
    manifest,
    options.upstream ? undefined : state.rev > 0 ? state.rev : undefined,
    options.upstream
  )
  /** Next tracked file snapshots. */
  const nextFiles: Record<string, { readonly hash: string; readonly text?: string }> = {
    ...state.files
  }
  const updated: string[] = []
  const merged: string[] = []
  const deleted: string[] = []
  const conflicts: string[] = []

  for (const entry of remote.files) {
    /** Remote blob bytes. */
    const remoteBytes = await options.transport.getBlob(manifest, entry.hash, options.upstream)
    /** Absolute local destination path. */
    const abs = join(root, entry.path)
    /** Previously synced base entry. */
    const baseEntry = state.files[entry.path]
    if (!existsSync(abs)) {
      mkdirSync(dirname(abs), { recursive: true })
      writeFileSync(abs, remoteBytes)
      updated.push(entry.path)
      nextFiles[entry.path] = {
        hash: entry.hash,
        ...(entry.path.endsWith('.json') ? { text: new TextDecoder().decode(remoteBytes) } : {})
      }
      continue
    }
    /** Current local file bytes. */
    const localBytes = readFileSync(abs)
    /** Current local SHA-256 hash. */
    const localHash = hashBytesHex(localBytes)
    if (localHash === entry.hash) {
      nextFiles[entry.path] = {
        hash: entry.hash,
        ...(entry.path.endsWith('.json') ? { text: new TextDecoder().decode(remoteBytes) } : {})
      }
      continue
    }
    if (baseEntry === undefined || localHash === baseEntry.hash) {
      writeFileSync(abs, remoteBytes)
      updated.push(entry.path)
      nextFiles[entry.path] = {
        hash: entry.hash,
        ...(entry.path.endsWith('.json') ? { text: new TextDecoder().decode(remoteBytes) } : {})
      }
      continue
    }
    // Both local and remote changed: structured 3-way merge for JSON; explicit conflict for TS/other.
    if (entry.path.endsWith('.json') && baseEntry.text !== undefined) {
      /** Structured 3-way JSON merge outcome. */
      const res = mergeJsonThreeWay(
        JSON.parse(baseEntry.text),
        JSON.parse(new TextDecoder().decode(localBytes)),
        JSON.parse(new TextDecoder().decode(remoteBytes))
      )
      if (res.conflicts.length === 0) {
        /** Serialized cleanly merged JSON. */
        const mergedText = `${JSON.stringify(res.merged, null, 2)}\n`
        writeFileSync(abs, mergedText)
        merged.push(entry.path)
        nextFiles[entry.path] = {
          hash: entry.hash,
          text: new TextDecoder().decode(remoteBytes)
        }
        continue
      }
    }
    conflicts.push(entry.path)
  }

  for (const delPath of remote.deleted) {
    /** Absolute file path to delete. */
    const abs = join(root, delPath)
    if (existsSync(abs)) {
      rmSync(abs, { force: true })
      deleted.push(delPath)
    }
    delete nextFiles[delPath]
  }

  /** Libraries updated in `part.libs.lock.json` when `--update-libs` is active. */
  const updatedLibs: string[] = []
  if (options.updateLibs && options.transport.resolveLibraryLatest) {
    /** Lockfile path. */
    const lockPath = join(root, 'part.libs.lock.json')
    if (existsSync(lockPath)) {
      /** Parsed library lockfile (canonical `version: 1` `libraries` map). */
      const lock = JSON.parse(readFileSync(lockPath, 'utf8')) as {
        version?: number
        libraries?: Record<string, { readonly ref?: string; rev?: number; path?: string }>
      }
      if (lock.libraries) {
        for (const [libId, entry] of Object.entries(lock.libraries)) {
          if (entry.ref !== 'latest') continue
          /** Latest available revision from catalog. */
          const latest = await options.transport.resolveLibraryLatest(libId)
          if (latest !== undefined && latest !== entry.rev) {
            entry.rev = latest
            updatedLibs.push(libId)
          }
        }
        if (updatedLibs.length > 0) {
          writeFileSync(lockPath, `${JSON.stringify(lock, null, 2)}\n`)
        }
      }
    }
  }

  if (!options.upstream && conflicts.length === 0) {
    writeSyncState(root, { rev: remote.rev, files: nextFiles })
  }

  return { rev: remote.rev, updated, merged, deleted, conflicts, updatedLibs }
}

/** Outcome of `syncPush`. */
export type ISyncPushResult =
  | {
      readonly ok: true
      readonly rev: number
      readonly changed: readonly string[]
      readonly deleted: readonly string[]
      readonly dryRun: boolean
    }
  | {
      readonly ok: false
      readonly reason: 'check-failed'
      readonly findings: readonly IFinding[]
    }
  | {
      readonly ok: false
      readonly reason: 'conflict'
      readonly currentRev: number
      readonly conflicts: readonly string[]
    }

/**
 * Validates the local project via `PartHost` (`scan → graph → check`) and pushes changed/deleted
 * files against the locally tracked base revision. Blocks on any check error even with `--force`.
 */
export async function syncPush(options: {
  readonly cwd: string
  readonly transport: ISyncTransport
  readonly dryRun?: boolean
  readonly paths?: readonly string[]
}): Promise<ISyncPushResult> {
  /** Located project root and manifest. */
  const { root, manifest } = findProjectDir(options.cwd)
  /** Scanned project & capability graph. */
  const project = await scanProject(root)
  const graph = buildGraph(project)
  /** Combined graph and AST/plugin contract findings. */
  const findings: IFinding[] = [
    ...graph.problems.map((message) => ({ level: 'error' as const, path: root, message })),
    ...checkProject(project)
  ]
  /** Blocking errors. */
  const errors = findings.filter((f) => f.level === 'error')
  if (errors.length > 0) {
    return { ok: false, reason: 'check-failed', findings: errors }
  }

  /** Local sync state and working files. */
  const state = readSyncState(root)
  const localMap = new Map<string, Uint8Array>()
  walkFiles(root, root, localMap)
  /** Optional path filter set for partial pushes. */
  const pathFilter = options.paths ? new Set(options.paths) : undefined

  /** Changed/added files relative to `state.files`. */
  const changes: { readonly path: string; readonly hash: string; readonly bytes: Uint8Array }[] = []
  for (const [path, bytes] of localMap) {
    if (pathFilter && !pathFilter.has(path)) continue
    /** SHA-256 of current file content. */
    const hash = hashBytesHex(bytes)
    if (state.files[path]?.hash !== hash) {
      changes.push({ path, hash, bytes })
    }
  }

  /** Deleted files present in `state.files` but absent locally. */
  const deletes: string[] = []
  for (const path of Object.keys(state.files)) {
    if (pathFilter && !pathFilter.has(path)) continue
    if (!localMap.has(path)) deletes.push(path)
  }

  if (options.dryRun) {
    return {
      ok: true,
      rev: state.rev,
      changed: changes.map((c) => c.path),
      deleted: deletes,
      dryRun: true
    }
  }

  /** Remote push response. */
  const response = await options.transport.putTree(manifest, {
    base: state.rev,
    changes,
    deletes
  })
  if (!response.ok) {
    return {
      ok: false,
      reason: 'conflict',
      currentRev: response.currentRev,
      conflicts: response.conflicts
    }
  }

  /** Next tracked file state after committed push. */
  const nextFiles: Record<string, { readonly hash: string; readonly text?: string }> = {
    ...state.files
  }
  for (const c of changes) {
    nextFiles[c.path] = {
      hash: c.hash,
      ...(c.path.endsWith('.json') ? { text: new TextDecoder().decode(c.bytes) } : {})
    }
  }
  for (const del of deletes) delete nextFiles[del]
  writeSyncState(root, { rev: response.rev, files: nextFiles })

  return {
    ok: true,
    rev: response.rev,
    changed: response.changed,
    deleted: response.deleted,
    dryRun: false
  }
}

/** Publishes the current local revision to `env` via `transport`. */
export async function syncPublish(
  cwd: string,
  env: string,
  transport: ISyncTransport
): Promise<{ readonly buildId: string; readonly artifactHash: string }> {
  /** Project manifest and local rev. */
  const { root, manifest } = findProjectDir(cwd)
  const state = readSyncState(root)
  if (!transport.publishEnv)
    throw createPartCliError(
      PartCliErrorCode.syncTransportUnsupported,
      PartCliText.syncTransportUnsupported('publishEnv')
    )
  return transport.publishEnv(manifest, env, state.rev)
}

/** Promotes `fromEnv` to `toEnv` via `transport` without rebuilding. */
export async function syncPromote(
  cwd: string,
  fromEnv: string,
  toEnv: string,
  transport: ISyncTransport
): Promise<{ readonly buildId: string; readonly artifactHash: string }> {
  /** Project manifest. */
  const { manifest } = findProjectDir(cwd)
  if (!transport.promoteEnv)
    throw createPartCliError(
      PartCliErrorCode.syncTransportUnsupported,
      PartCliText.syncTransportUnsupported('promoteEnv')
    )
  return transport.promoteEnv(manifest, fromEnv, toEnv)
}

/** Rolls back `env` via `transport`. */
export async function syncRollback(
  cwd: string,
  env: string,
  transport: ISyncTransport
): Promise<{ readonly buildId: string; readonly artifactHash: string }> {
  /** Project manifest. */
  const { manifest } = findProjectDir(cwd)
  if (!transport.rollbackEnv)
    throw createPartCliError(
      PartCliErrorCode.syncTransportUnsupported,
      PartCliText.syncTransportUnsupported('rollbackEnv')
    )
  return transport.rollbackEnv(manifest, env)
}

/** Result of `saveMetadataEdit` under `files` or `server` metadata authority mode. */
export type ISaveMetadataEditResult =
  | {
      readonly ok: true
      readonly mode: 'files' | 'server'
      readonly changed: readonly string[]
      readonly rev?: number
    }
  | {
      readonly ok: false
      readonly mode: 'files' | 'server'
      readonly reason: 'edit-failed' | 'conflict'
      readonly message?: string
      readonly currentRev?: number
      readonly conflicts?: readonly string[]
    }

/**
 * Applies a metadata editor command honoring `part.project.json`'s `metadataMode`:
 *
 * - `'files'` (default): writes directly to local project files.
 * - `'server'`: applies the edit in an isolated staging copy and persists the changed metadata to the
 *   remote catalog via `putTree` using the current revision (leaving the local checkout untouched
 *   until `syncPull` fetches the new revision).
 */
export async function saveMetadataEdit(options: {
  readonly cwd: string
  readonly command: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly transport?: ISyncTransport
  readonly baseRev?: number
}): Promise<ISaveMetadataEditResult> {
  /** Located project root and manifest. */
  const { root, manifest } = findProjectDir(options.cwd)
  /** Active metadata authority mode (`'files'` by default). */
  const mode = manifest.metadataMode ?? 'files'
  if (mode === 'files') {
    /** Before-edit local snapshot for diffing changed files. */
    const before = new Map<string, Uint8Array>()
    walkFiles(root, root, before)
    try {
      executeEditCommand(
        root,
        options.command,
        options.payload,
        await editOptionsFor(root, options.command, options.payload)
      )
    } catch (error) {
      return {
        ok: false,
        mode: 'files',
        reason: 'edit-failed',
        message: error instanceof Error ? error.message : String(error)
      }
    }
    /** After-edit local snapshot. */
    const after = new Map<string, Uint8Array>()
    walkFiles(root, root, after)
    /** Paths whose contents changed locally. */
    const changed: string[] = []
    for (const [path, bytes] of after) {
      const prev = before.get(path)
      if (prev === undefined || hashBytesHex(prev) !== hashBytesHex(bytes)) changed.push(path)
    }
    return { ok: true, mode: 'files', changed }
  }

  if (!options.transport) {
    throw createPartCliError(
      PartCliErrorCode.syncTransportUnsupported,
      PartCliText.syncTransportUnsupported('putTree')
    )
  }

  /** Local tracking state providing base revision when `options.baseRev` is omitted. */
  const state = readSyncState(root)
  /** Isolated staging directory where the metadata edit is applied before remote commit. */
  const stageDir = mkdtempSync(join(tmpdir(), 'partom-server-edit-'))
  try {
    /** Current local files copied into staging directory. */
    const before = new Map<string, Uint8Array>()
    walkFiles(root, root, before)
    for (const [relPath, bytes] of before) {
      const dest = join(stageDir, relPath)
      mkdirSync(dirname(dest), { recursive: true })
      writeFileSync(dest, bytes)
    }
    try {
      executeEditCommand(
        stageDir,
        options.command,
        options.payload,
        await editOptionsFor(stageDir, options.command, options.payload)
      )
    } catch (error) {
      return {
        ok: false,
        mode: 'server',
        reason: 'edit-failed',
        message: error instanceof Error ? error.message : String(error)
      }
    }
    /** Staged files after the edit. */
    const after = new Map<string, Uint8Array>()
    walkFiles(stageDir, stageDir, after)
    /** Changed metadata files to push to the server. */
    const changes: { readonly path: string; readonly hash: string; readonly bytes: Uint8Array }[] =
      []
    for (const [relPath, bytes] of after) {
      const prev = before.get(relPath)
      const hash = hashBytesHex(bytes)
      if (prev === undefined || hashBytesHex(prev) !== hash) {
        changes.push({ path: relPath, hash, bytes })
      }
    }
    /** Remote commit response using the shared revision number. */
    const pushed = await options.transport.putTree(manifest, {
      base: options.baseRev ?? state.rev,
      changes,
      deletes: []
    })
    if (!pushed.ok) {
      return {
        ok: false,
        mode: 'server',
        reason: 'conflict',
        currentRev: pushed.currentRev,
        conflicts: pushed.conflicts
      }
    }
    return { ok: true, mode: 'server', rev: pushed.rev, changed: pushed.changed }
  } finally {
    rmSync(stageDir, { recursive: true, force: true })
  }
}
