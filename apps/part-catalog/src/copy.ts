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
import { StoreKey } from './text.ts'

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

/**
 * Copies a project atomically inside one `CatalogStore.transaction`.
 *
 * Preserves:
 *
 * - Source tree files & content-addressed blobs (including `part.libs.lock.json`)
 * - Active assets & asset bytes
 * - Environment definitions (`clientUrl`/`previewUrl` shape) without published artifacts/pointers
 * - Project `kind`, `metadataMode`, and `preset`
 *
 * Excludes:
 *
 * - Members, grants, tokens, secret values, audit logs, and published build artifacts.
 */
export async function copyProject(
  store: CatalogStore,
  input: ICopyProjectInput
): Promise<ICopyProjectResult> {
  /** Shared tree reader/writer. */
  const treeStore = new ProjectTreeStore()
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
      /** Existing target record check. */
      const existing = await readProject(tx, dstPrefix)
      if (existing !== undefined) {
        throw new CatalogFailure(Code.projectExists)
      }

      /** Source tree head at copy time. */
      const srcHead = await treeStore.readHead(tx, srcPrefix)
      /** Copied file entries indexed by path. */
      const dstFiles: Record<
        string,
        { readonly path: string; readonly hash: string; readonly size: number }
      > = {}
      /** Number of copied tree files. */
      let copiedFiles = 0
      for (const [path, file] of Object.entries(srcHead.files)) {
        /** Source blob bytes. */
        const blob = await treeStore.readBlob(tx, srcPrefix, file.hash)
        if (blob !== null) {
          /** Destination blob bytes (with `part.project.json` title/scope updated for the copy). */
          const nextBlob =
            path === 'part.project.json'
              ? rewriteCopiedProjectJson(blob, dstRef, input.target.title)
              : blob
          /** Destination content hash. */
          const nextHash = nextBlob === blob ? file.hash : sha256Bytes(nextBlob)
          await tx.putBytes(TreeKey.blob(dstPrefix, nextHash), nextBlob)
          dstFiles[path] = { path: file.path, hash: nextHash, size: nextBlob.byteLength }
        } else {
          dstFiles[path] = { ...file }
        }
        copiedFiles += 1
      }

      /** Target tree starts at rev 1 if source had files, else rev 0. */
      const dstRev = copiedFiles > 0 ? 1 : 0
      await tx.put(TreeKey.head(dstPrefix), {
        rev: dstRev,
        files: dstFiles,
        updatedAt: input.now
      } satisfies IProjectTreeHead)

      /** Copied active project assets. */
      const copiedAssets = await copyProjectAssets(tx, srcPrefix, dstPrefix)

      /** New project record carrying `upstream` and environment definitions (no artifacts). */
      const created: IProjectRecord = {
        id: dstRef.project,
        title: input.target.title,
        ...(input.target.description === undefined
          ? {}
          : { description: input.target.description }),
        environments: srcProject.environments,
        settings: { ...srcProject.settings },
        createdBy: input.actor,
        createdAt: input.now,
        version: 1,
        ...(srcProject.kind === undefined ? {} : { kind: srcProject.kind }),
        ...(srcProject.libraryScope === undefined ? {} : { libraryScope: srcProject.libraryScope }),
        ...(srcProject.metadataMode === undefined ? {} : { metadataMode: srcProject.metadataMode }),
        ...(srcProject.preset === undefined ? {} : { preset: { ...srcProject.preset } }),
        upstream: {
          tenant: input.source.tenant,
          workspace: input.source.workspace,
          project: input.source.project,
          rev: srcHead.rev
        }
      }
      await writeProject(tx, dstRef, created)
      await tx.put(StoreKey.p.draft(dstPrefix), emptyDraft())
      /** Clean catalog state with zero environment build pointers. */
      const cleanState: IProjectCatalogState = { envs: {}, publicRead: {} }
      await tx.put(StoreKey.p.state(dstPrefix), cleanState)

      if (input.beforeCommit !== undefined) {
        await input.beforeCommit(tx)
      }

      return { project: created, rev: dstRev, copiedFiles, copiedAssets }
    })
  } catch (error) {
    if (error instanceof CatalogFailure) throw error
    throw new CatalogFailure(Code.copyFailed, { cause: error })
  }
}
