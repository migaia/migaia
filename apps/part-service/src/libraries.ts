/**
 * Tenant- and workspace-scoped material library projects and visibility resolution.
 *
 * Tenant libraries live under an explicit tenant index (`t/<tenant>/tenant-lib/<id>`) so any
 * project in the tenant can resolve them in O(1) while mutations require tenant-level admin/owner
 * permission. Workspace libraries live strictly inside their owning workspace and are treated as
 * non-existent from other workspaces.
 */
import { emptyDraft } from './drafts.ts'
import { CatalogFailure, Code } from './failure.ts'
import {
  emptyState,
  prefixOf,
  readProject,
  writeProject,
  type IProjectRef
} from './project-core.ts'
import {
  ProjectTreeStore,
  sha256Bytes,
  type ITreePullResult,
  type ITreePushResult
} from './project-tree/index.ts'
import type { IProjectRecord } from './records.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import { ProjectFile, StoreKey } from './text.ts'
import { requireWorkspace } from './identity/workspaces.ts'

/** Index pointer stored for each tenant-wide library project. */
type ITenantLibraryPointer = {
  readonly workspace: string
  readonly project: string
}

/** Input accepted by `LibraryService.create`. */
export type ICreateLibraryInput = {
  readonly tenant: string
  readonly workspace: string
  readonly id: string
  readonly title: string
  readonly scope: 'tenant' | 'workspace'
  readonly actor: string
  readonly now: string
}

/** Resolved library reference visible to a requesting project. */
export type IResolvedLibrary = {
  readonly ref: IProjectRef
  readonly scope: 'tenant' | 'workspace'
  readonly record: IProjectRecord
}

/** Parsed structure of `part.libs.lock.json`. */
export type ILibsLockDocument = {
  readonly version?: number
  readonly libraries?: Record<
    string,
    { readonly ref?: string; rev?: number; readonly path?: string; readonly scope?: string }
  >
}

/** Key helpers for O(1) tenant library lookup. */
export const LibraryKey = {
  tenantIndex: (tenant: string, id: string): string =>
    `${StoreKey.tenant.scope(tenant)}/tenant-lib/${encodeURIComponent(id)}`,
  tenantIndexPrefix: (tenant: string): string => `${StoreKey.tenant.scope(tenant)}/tenant-lib/`
} as const

/** Manages creation, scoped visibility lookup, and lockfile updates for material libraries. */
export class LibraryService {
  /** Backing catalog store. */
  readonly #store: CatalogStore
  /** Shared source tree store. */
  readonly #tree = new ProjectTreeStore()

  /** Binds the service to `store`. */
  constructor(store: CatalogStore) {
    this.#store = store
  }

  /**
   * Creates a tenant- or workspace-scoped material library project inside one transaction.
   *
   * Tenant libraries are indexed in `LibraryKey.tenantIndex` for O(1) cross-workspace discovery.
   */
  async create(input: ICreateLibraryInput): Promise<IProjectRecord> {
    /** Library project coordinates. */
    const ref: IProjectRef = {
      tenant: input.tenant,
      workspace: input.workspace,
      project: input.id
    }
    /** Project storage prefix. */
    const prefix = prefixOf(ref)
    return this.#store.transaction(async (tx) => {
      await requireWorkspace(tx, input.tenant, input.workspace)
      /** Existing project record check. */
      const existing = await tx.json<IProjectRecord>(StoreKey.p.record(prefix))
      if (existing !== undefined) throw new CatalogFailure(Code.projectExists)
      if (input.scope === 'tenant') {
        /** Existing tenant-library index entry check. */
        const existingTenant = await tx.json<ITenantLibraryPointer>(
          LibraryKey.tenantIndex(input.tenant, input.id)
        )
        if (existingTenant !== undefined) throw new CatalogFailure(Code.projectExists)
      }
      /** Created library project record. */
      const record: IProjectRecord = {
        id: input.id,
        title: input.title,
        environments: {},
        settings: { saveRetention: 50 },
        createdBy: input.actor,
        createdAt: input.now,
        version: 1,
        kind: 'library',
        libraryScope: input.scope
      }
      await writeProject(tx, ref, record)
      await tx.put(StoreKey.p.state(prefix), emptyState())
      await tx.put(StoreKey.p.draft(prefix), emptyDraft())
      if (input.scope === 'tenant') {
        await tx.put(LibraryKey.tenantIndex(input.tenant, input.id), {
          workspace: input.workspace,
          project: input.id
        } satisfies ITenantLibraryPointer)
      }
      return record
    })
  }

  /**
   * Resolves `libId` strictly under `requesting`'s visibility rules:
   *
   * 1. A workspace library in the exact same workspace is visible.
   * 2. A tenant library in the same tenant is visible across all workspaces.
   * 3. A workspace library belonging to any other workspace returns `undefined`.
   */
  async resolveForProject(
    kv: ICatalogKv,
    requesting: IProjectRef,
    libId: string
  ): Promise<IResolvedLibrary | undefined> {
    /** Candidate library in the requesting project's own workspace. */
    const localRef: IProjectRef = {
      tenant: requesting.tenant,
      workspace: requesting.workspace,
      project: libId
    }
    /** Local library record, if any. */
    const local = await kv.json<IProjectRecord>(StoreKey.p.record(prefixOf(localRef)))
    if (local !== undefined && local.deletedAt === undefined && local.kind === 'library') {
      return {
        ref: localRef,
        scope: local.libraryScope ?? 'workspace',
        record: local
      }
    }
    /** Tenant-wide library pointer looked up in O(1). */
    const pointer = await kv.json<ITenantLibraryPointer>(
      LibraryKey.tenantIndex(requesting.tenant, libId)
    )
    if (pointer === undefined) return undefined
    /** Tenant library project coordinates. */
    const tenantRef: IProjectRef = {
      tenant: requesting.tenant,
      workspace: pointer.workspace,
      project: pointer.project
    }
    /** Tenant library record. */
    const tenantRecord = await kv.json<IProjectRecord>(StoreKey.p.record(prefixOf(tenantRef)))
    if (
      tenantRecord === undefined ||
      tenantRecord.deletedAt !== undefined ||
      tenantRecord.kind !== 'library' ||
      tenantRecord.libraryScope !== 'tenant'
    ) {
      return undefined
    }
    return { ref: tenantRef, scope: 'tenant', record: tenantRecord }
  }

  /**
   * Reads the source tree of `libId` visible to `requesting`, or throws `SCOPE_NOT_FOUND` when the
   * library does not exist or belongs to another workspace.
   */
  async readTreeForProject(
    kv: ICatalogKv,
    requesting: IProjectRef,
    libId: string,
    since?: number
  ): Promise<{
    readonly library: IResolvedLibrary
    readonly tree: ITreePullResult
  }> {
    /** Resolved visible library. */
    const library = await this.resolveForProject(kv, requesting, libId)
    if (library === undefined) throw new CatalogFailure(Code.scopeNotFound)
    /** Source tree pull response for the library. */
    const tree = await this.#tree.getTree(kv, prefixOf(library.ref), since)
    return { library, tree }
  }

  /**
   * Resolves every `ref: "latest"` entry in `ref`'s `part.libs.lock.json` against visible libraries
   * and commits an updated lockfile revision with history metadata when any revision changed.
   */
  async updateProjectLockfile(
    ref: IProjectRef,
    actor: string,
    now: string
  ): Promise<{
    readonly updated: readonly string[]
    readonly push?: ITreePushResult
  }> {
    /** Project prefix. */
    const prefix = prefixOf(ref)
    return this.#store.transaction(async (tx) => {
      /** Project record check. */
      const project = await readProject(tx, prefix)
      if (project === undefined || project.deletedAt !== undefined) {
        throw new CatalogFailure(Code.scopeNotFound)
      }
      /** Current tree head. */
      const head = await this.#tree.readHead(tx, prefix)
      /** Existing lockfile entry. */
      const lockEntry = head.files[ProjectFile.libsLock]
      if (lockEntry === undefined) return { updated: [] }
      /** Lockfile blob bytes. */
      const lockBytes = await this.#tree.readBlob(tx, prefix, lockEntry.hash)
      if (lockBytes === null) return { updated: [] }
      /** Parsed lockfile document. */
      const lock = JSON.parse(new TextDecoder().decode(lockBytes)) as ILibsLockDocument
      if (lock.libraries === undefined) return { updated: [] }
      /** Libraries whose pinned revision moved forward. */
      const updated: string[] = []
      for (const [libId, entry] of Object.entries(lock.libraries)) {
        if (entry.ref !== 'latest') continue
        /** Visible library resolved under project visibility rules. */
        const visible = await this.resolveForProject(tx, ref, libId)
        if (visible === undefined) throw new CatalogFailure(Code.scopeNotFound)
        /** Current head of the resolved library. */
        const libHead = await this.#tree.readHead(tx, prefixOf(visible.ref))
        if (libHead.rev !== entry.rev) {
          entry.rev = libHead.rev
          updated.push(libId)
        }
      }
      if (updated.length === 0) return { updated }
      /** Encoded updated lockfile bytes. */
      const nextBytes = new TextEncoder().encode(`${JSON.stringify(lock, null, 2)}\n`)
      /** Committed tree push recording the lockfile update in project history. */
      const push = await this.#tree.putTree(tx, prefix, {
        base: head.rev,
        changes: [
          {
            path: ProjectFile.libsLock,
            bytes: nextBytes,
            hash: sha256Bytes(nextBytes)
          }
        ],
        actor,
        now,
        reason: `libs.update:${updated.join(',')}`
      })
      return { updated, push }
    })
  }
}
