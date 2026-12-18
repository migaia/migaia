/**
 * Atomic project copy.
 *
 * Copies source tree (files + content-addressed blobs, including `part.libs.lock.json`), metadata,
 * assets, preset reference, and environment definitions (WITHOUT built artifacts, members, grants,
 * tokens, secret values, or audit history). Records `upstream: { tenant, workspace, project, rev }`
 * on the new project record. Runs inside a single storage transaction so any mid-copy error rolls
 * back cleanly leaving zero partial state.
 */
import { CatalogFailure, Code } from './failure.ts'
import { emptyDraft } from './drafts.ts'
import { prefixOf, readProject, writeProject, type IProjectRef } from './project-core.ts'
import {
  ProjectTreeStore,
  sha256Bytes,
  TreeKey,
  type IProjectTreeHead
} from './project-tree/index.ts'
import type { IAssetRecord, IProjectCatalogState, IProjectRecord } from './records.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import type { ILibsLockDocument } from './libraries.ts'
import { ProjectFile, StoreKey } from './text.ts'
import { requireWorkspace } from './identity/workspaces.ts'

/** Input accepted by `copyProject`. */
export type ICopyProjectInput = {
  readonly source: IProjectRef
  readonly target: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
    readonly title: string
    readonly description?: string
  }
  readonly actor: string
  readonly now: string
  /** Optional hook invoked right before committing (used by tests to prove atomic rollback). */
  readonly beforeCommit?: (tx: ICatalogKv) => Promise<void> | void
}

/** Result returned by a successful `copyProject`. */
export type ICopyProjectResult = {
  readonly project: IProjectRecord
  readonly rev: number
  readonly copiedFiles: number
  readonly copiedAssets: number
}

/**
 * Rewrites `part.project.json` in a copied project tree so its scope fields and `title` reflect the
 * copied destination project instead of the upstream source.
 */
function rewriteCopiedProjectJson(
  blob: Uint8Array,
  dstRef: IProjectRef,
  title: string
): Uint8Array {
  try {
    /** Decoded source `part.project.json` object. */
    const parsed = JSON.parse(new TextDecoder().decode(blob)) as Record<string, unknown>
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return blob
    /** Rewritten metadata object for the destination project. */
    const updated: Record<string, unknown> = {
      ...parsed,
      org: dstRef.tenant,
      workspace: dstRef.workspace,
      project: dstRef.project,
      title
    }
    if (typeof parsed.name === 'string') updated.name = dstRef.project
    if (typeof parsed.id === 'string') updated.id = dstRef.project
    return new TextEncoder().encode(`${JSON.stringify(updated, null, 2)}\n`)
  } catch {
    return blob
  }
}

/** Copies all active asset records & bytes from `srcPrefix` into `dstPrefix` (excludes deleted). */
async function copyProjectAssets(
  tx: ICatalogKv,
  srcPrefix: string,
  dstPrefix: string
): Promise<number> {
  /** Source asset records. */
  const records = await tx.scan<IAssetRecord>(StoreKey.p.assetPrefix(srcPrefix))
  /** Count of copied active assets. */
  let copied = 0
  for (const entry of records) {
    if (entry.value.deleted === true) continue
    /** Asset content bytes when stored under project prefix. */
    const bytes = await tx.bytes(`${srcPrefix}/asset-bytes/${entry.value.hash}`)
    if (bytes !== null) {
      await tx.putBytes(`${dstPrefix}/asset-bytes/${entry.value.hash}`, bytes)
    }
    await tx.put(StoreKey.p.asset(dstPrefix, entry.value.hash), {
      ...entry.value,
      usageCount: 0
    })
    copied += 1
  }
  return copied
}

/** Shared tree reader/writer of the copy. */
const TREE = new ProjectTreeStore()

/**
 * Copies the tree of `srcPrefix` into `dstPrefix` with its blobs; `rewrite` may replace the bytes
 * of a file (the copied project's identity). Returns the source head and the number of files.
 */
async function copyTree(
  tx: ICatalogKv,
  srcPrefix: string,
  dstPrefix: string,
  now: string,
  rewrite: (path: string, blob: Uint8Array) => Uint8Array
): Promise<{ readonly head: IProjectTreeHead; readonly files: number }> {
  /** Source tree head at copy time. */
  const head = await TREE.readHead(tx, srcPrefix)
  /** Copied file entries indexed by path. */
  const dstFiles: Record<
    string,
    { readonly path: string; readonly hash: string; readonly size: number }
  > = {}
  /** Number of copied tree files. */
  let files = 0
  for (const [path, file] of Object.entries(head.files)) {
    /** Source blob bytes. */
    const blob = await TREE.readBlob(tx, srcPrefix, file.hash)
    if (blob !== null) {
      /** Destination blob bytes. */
      const nextBlob = rewrite(path, blob)
      /** Destination content hash. */
      const nextHash = nextBlob === blob ? file.hash : sha256Bytes(nextBlob)
      await tx.putBytes(TreeKey.blob(dstPrefix, nextHash), nextBlob)
      dstFiles[path] = { path: file.path, hash: nextHash, size: nextBlob.byteLength }
    } else {
      dstFiles[path] = { ...file }
    }
    files += 1
  }
  await tx.put(TreeKey.head(dstPrefix), {
    rev: files > 0 ? 1 : 0,
    files: dstFiles,
    updatedAt: now
  } satisfies IProjectTreeHead)
  return { head, files }
}

/**
 * Writes the record, empty draft and clean run state of a copy of `src` at `dstRef`, with
 * environment definitions and no artifacts; `upstream` names the source at `rev`.
 */
async function writeCopyRecord(
  tx: ICatalogKv,
  src: { readonly ref: IProjectRef; readonly record: IProjectRecord; readonly rev: number },
  dstRef: IProjectRef,
  meta: {
    readonly title: string
    readonly description?: string
    readonly actor: string
    readonly now: string
  }
): Promise<IProjectRecord> {
  /** Source project record. */
  const srcProject = src.record
  /** New project record carrying `upstream` and environment definitions (no artifacts). */
  const created: IProjectRecord = {
    id: dstRef.project,
    title: meta.title,
    ...(meta.description === undefined ? {} : { description: meta.description }),
    environments: srcProject.environments,
    settings: { ...srcProject.settings },
    createdBy: meta.actor,
    createdAt: meta.now,
    version: 1,
    ...(srcProject.kind === undefined ? {} : { kind: srcProject.kind }),
    ...(srcProject.libraryScope === undefined ? {} : { libraryScope: srcProject.libraryScope }),
    ...(srcProject.metadataMode === undefined ? {} : { metadataMode: srcProject.metadataMode }),
    ...(srcProject.preset === undefined ? {} : { preset: { ...srcProject.preset } }),
    upstream: {
      tenant: src.ref.tenant,
      workspace: src.ref.workspace,
      project: src.ref.project,
      rev: src.rev
    }
  }
  /** Destination key prefix. */
  const dstPrefix = prefixOf(dstRef)
  await writeProject(tx, dstRef, created)
  await tx.put(StoreKey.p.draft(dstPrefix), emptyDraft())
  /** Clean catalog state with zero environment build pointers. */
  const cleanState: IProjectCatalogState = { envs: {}, publicRead: {} }
  await tx.put(StoreKey.p.state(dstPrefix), cleanState)
  return created
}

/** Ids of the workspace library projects (`../<id>`) named by the library lock bytes `lock`. */
function workspaceLibraryIds(lock: Uint8Array | null): string[] {
  if (lock === null) return []
  /** Parsed lock; an unreadable lock names no library, as the build reads it the same way. */
  let parsed: ILibsLockDocument
  try {
    parsed = JSON.parse(new TextDecoder().decode(lock)) as ILibsLockDocument
  } catch {
    return []
  }
  /** Library project ids in lock order. */
  const ids: string[] = []
  for (const entry of Object.values(parsed.libraries ?? {})) {
    /** Sibling id after `../`, without trailing slashes. */
    const id = entry.path?.startsWith('../') ? entry.path.slice(3).replace(/\/+$/, '') : ''
    if (id.length > 0 && !id.includes('/')) ids.push(id)
  }
  return ids
}

/**
 * Copies into the target workspace each workspace library the copied project uses and the target
 * workspace lacks, so `../<id>` resolves there as it did at the source. A library already present
 * is kept; a library missing at the source is left for the build to report.
 */
async function copyWorkspaceLibraries(
  tx: ICatalogKv,
  source: IProjectRef,
  target: IProjectRef,
  lockHash: string | undefined,
  meta: { readonly actor: string; readonly now: string }
): Promise<void> {
  if (lockHash === undefined || source.workspace === target.workspace) return
  /** Library lock bytes of the source project. */
  const lock = await TREE.readBlob(tx, prefixOf(source), lockHash)
  for (const id of workspaceLibraryIds(lock)) {
    /** Library at the source and at the target. */
    const srcLib: IProjectRef = { ...source, project: id }
    const dstLib: IProjectRef = { ...target, project: id }
    if ((await readProject(tx, prefixOf(dstLib))) !== undefined) continue
    /** Source library record. */
    const record = await readProject(tx, prefixOf(srcLib))
    if (record === undefined || record.deletedAt !== undefined) continue
    /** Copied library tree. */
    const tree = await copyTree(tx, prefixOf(srcLib), prefixOf(dstLib), meta.now, keepBlob)
    await copyProjectAssets(tx, prefixOf(srcLib), prefixOf(dstLib))
    await writeCopyRecord(tx, { ref: srcLib, record, rev: tree.head.rev }, dstLib, {
      title: record.title,
      ...meta
    })
  }
}

/** Keeps a copied blob as it is (library copies keep their own identity). */
function keepBlob(_path: string, blob: Uint8Array): Uint8Array {
  return blob
}

/**
 * Copies a project atomically inside one `CatalogStore.transaction`.
 *
 * Preserves:
 *
 * - Source tree files & content-addressed blobs (including `part.libs.lock.json`)
 * - Active assets & asset bytes
 * - Environment definitions (`clientUrl`/`previewUrl` shape) without published artifacts/pointers
 * - Project `kind`, `metadataMode`, and `preset`
 * - The workspace libraries it uses, copied into a target workspace that lacks them
 *
 * Excludes:
 *
 * - Members, grants, tokens, secret values, audit logs, and published build artifacts.
 */
export async function copyProject(
  store: CatalogStore,
  input: ICopyProjectInput
): Promise<ICopyProjectResult> {
  /** Source key prefix. */
  const srcPrefix = prefixOf(input.source)
  /** Destination ref. */
  const dstRef: IProjectRef = {
    tenant: input.target.tenant,
    workspace: input.target.workspace,
    project: input.target.project
  }
  /** Destination key prefix. */
  const dstPrefix = prefixOf(dstRef)

  try {
    return await store.transaction(async (tx) => {
      /** Source project record. */
      const srcProject = await readProject(tx, srcPrefix)
      if (srcProject === undefined || srcProject.deletedAt !== undefined) {
        throw new CatalogFailure(Code.scopeNotFound)
      }
      await requireWorkspace(tx, dstRef.tenant, dstRef.workspace)
      if ((await readProject(tx, dstPrefix)) !== undefined) {
        throw new CatalogFailure(Code.projectExists)
      }
      /** Copied tree, with `part.project.json` rewritten for the copy. */
      const tree = await copyTree(tx, srcPrefix, dstPrefix, input.now, (path, blob) =>
        path === ProjectFile.projectJson
          ? rewriteCopiedProjectJson(blob, dstRef, input.target.title)
          : blob
      )
      /** Copied active project assets. */
      const copiedAssets = await copyProjectAssets(tx, srcPrefix, dstPrefix)
      /** Record of the copy. */
      const created = await writeCopyRecord(
        tx,
        { ref: input.source, record: srcProject, rev: tree.head.rev },
        dstRef,
        {
          title: input.target.title,
          ...(input.target.description === undefined
            ? {}
            : { description: input.target.description }),
          actor: input.actor,
          now: input.now
        }
      )
      await copyWorkspaceLibraries(
        tx,
        input.source,
        dstRef,
        tree.head.files[ProjectFile.libsLock]?.hash,
        { actor: input.actor, now: input.now }
      )

      if (input.beforeCommit !== undefined) {
        await input.beforeCommit(tx)
      }

      return {
        project: created,
        rev: tree.files > 0 ? 1 : 0,
        copiedFiles: tree.files,
        copiedAssets
      }
    })
  } catch (error) {
    if (error instanceof CatalogFailure) throw error
    throw new CatalogFailure(Code.copyFailed, { cause: error })
  }
}
