import type { IAuthorKind, IDescriptor } from '@migaia/part-contract'
import type {
  CheckpointOrigin,
  EnvironmentName,
  HistoryEntryKind,
  IVersionNote,
  RevisionLifecycle
} from '@migaia/part-contract/commands'

/** Environment addresses of a project. */
export type IEnvironmentAddresses = { readonly clientUrl?: string; readonly previewUrl?: string }

/**
 * Project record `P/project`; every field is written by the project commands of this service.
 * `archived` and the three delete fields are independent states.
 */
export type IProjectRecord = {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly environments: Readonly<Partial<Record<EnvironmentName, IEnvironmentAddresses>>>
  readonly settings: { readonly saveRetention: number }
  readonly createdBy: string
  readonly createdAt: string
  readonly version: number
  readonly archived?: boolean
  readonly deletedAt?: string
  readonly deletedBy?: string
  readonly purgeAt?: string
  /** Project classification: normal application or shared material library. */
  readonly kind?: 'app' | 'library'
  /** Visibility and ownership scope when `kind` is `'library'`. */
  readonly libraryScope?: 'tenant' | 'workspace'
  /** Authoritative metadata source mode (`files` for git-first, `server` for catalog-first). */
  readonly metadataMode?: 'files' | 'server'
  /** Preset applied when creating or updating the project. */
  readonly preset?: { readonly id: string; readonly version: number }
  /** Recorded source project and revision when created via project copy. */
  readonly upstream?: {
    readonly tenant: string
    readonly workspace: string
    readonly project: string
    readonly rev: number
  }
}

/** One environment pointer: the build id, artifact hash, revision, and move sequence. */
export type IEnvPointer = {
  readonly buildId: string
  readonly artifactHash: string
  readonly rev: number
  readonly seq: number
}

/** Project run state `P/catalog-state`: environment pointers and public read flags. */
export type IProjectCatalogState = {
  readonly envs: Readonly<Partial<Record<EnvironmentName, IEnvPointer>>>
  readonly publicRead: Readonly<Partial<Record<EnvironmentName, boolean>>>
}

/** One unresolved conflict on a file path in the server-mode working tree. */
export type IDraftConflict = {
  readonly path: string
  readonly pointer?: string
}

/** Stored project tree content of a checkpoint or server-mode draft (`path -> UTF-8 text`). */
export type IStoredContent = {
  readonly rev: number
  readonly treeHash: string
  readonly files: Readonly<Record<string, string>>
}

/** Draft record `P/draft`; `version` is the optimistic working-tree version. */
export type IDraftRecord = {
  readonly version: number
  readonly baseRev: number
  readonly treeHash: string
  readonly files: Readonly<Record<string, string>>
  readonly conflicts: readonly IDraftConflict[]
  readonly conflictsSince?: string
  /** Reference of the checkpoint the current content was last recorded as. */
  readonly latestCheckpoint?: string
}

/** Immutable checkpoint record; `id` is the hash of the record without `id`. */
export type ICheckpointRecord = {
  readonly id: string
  readonly seq: number
  readonly origin: CheckpointOrigin
  readonly from?: string
  readonly contentHash: string
  readonly rev: number
  readonly draftVersion: number
  readonly note: IVersionNote
  readonly label?: string
  readonly createdAt: string
}

/** One timeline event of a project or material history. */
export type IVersionEvent = {
  readonly seq: number
  readonly ref: string
  readonly kind: HistoryEntryKind
  readonly origin?: CheckpointOrigin
  readonly contentHash?: string
  readonly label?: string
  readonly env?: EnvironmentName
  readonly from?: string
  readonly buildId?: string
  readonly artifactHash?: string
  readonly rev?: number
  readonly sequence?: number
  readonly note: IVersionNote
  readonly at: string
}

/** One environment move `P/env/<env>/<seq>`. */
export type IReleaseRecord = {
  readonly sequence: number
  readonly kind: 'publish' | 'promote' | 'rollback'
  readonly buildId: string
  readonly artifactHash: string
  readonly rev: number
  readonly ref: string
  readonly at: string
}

/** Material record; `version` is the optimistic version of the working copy and pointers. */
export type IMaterialRecord = {
  readonly id: string
  readonly scope: { readonly level: 'tenant' | 'workspace' | 'project'; readonly id: string }
  readonly kind: string
  readonly active?: string
  readonly latest: string
  readonly seq: number
  readonly version: number
  readonly workingHash: string
  readonly usageCount: number
  readonly dependsOn: readonly string[]
  readonly createdAt: string
}

/** Immutable material revision. */
export type IRevisionRecord = {
  readonly materialId: string
  readonly revision: string
  readonly seq: number
  readonly lifecycle: RevisionLifecycle
  readonly origin: CheckpointOrigin
  readonly from?: string
  readonly descriptor: IDescriptor
  readonly module?: { readonly name: string; readonly source: string }
  readonly author: string
  readonly authorKind: IAuthorKind
  readonly note: IVersionNote
  readonly createdAt: string
}

/** Working copy of a material. */
export type IWorkingCopy = {
  readonly descriptor: IDescriptor
  readonly module?: { readonly name: string; readonly source: string }
}

/** Asset record `P/asset/<hash>`. */
export type IAssetRecord = {
  readonly hash: string
  readonly name: string
  readonly type: string
  readonly size: number
  readonly width?: number
  readonly height?: number
  readonly note?: string
  readonly createdBy: string
  readonly createdAt: string
  readonly version: number
  readonly deleted?: boolean
}
