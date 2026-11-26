import type {
  IAuthorKind,
  IBlueprint,
  ICapabilityManifest,
  IDescriptor,
  IRemoteModuleRef
} from '@migaia/part-contract'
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

/** One environment pointer: the snapshot, its tag and how many moves the environment had. */
export type IEnvPointer = { readonly snapshot: string; readonly tag: string; readonly seq: number }

/** Project run state `P/catalog-state`: pointers, public read flags and the usage index flag. */
export type IProjectCatalogState = {
  readonly envs: Readonly<Partial<Record<EnvironmentName, IEnvPointer>>>
  readonly publicRead: Readonly<Partial<Record<EnvironmentName, boolean>>>
  readonly usageStale?: boolean
}

/** One draft module: its source when known and its current build. */
export type IDraftModule = {
  readonly name: string
  readonly source?: string
  readonly built: IRemoteModuleRef
}

/** One conflict left by a rebase. */
export type IDraftConflict = {
  readonly address?: string
  readonly facet?: string
  readonly pointer?: string
  readonly blueprint?: string
  readonly module?: string
}

/**
 * Lock entry of one online material in a draft: the revision content hash and whether it was added
 * by `draft.pin` before any reference (kept by saves until first referenced, then released).
 */
export type ILockEntry = { readonly revision: string; readonly held?: boolean }

/** Draft record `P/draft`; `version` is the optimistic draft version. */
export type IDraftRecord = {
  readonly version: number
  readonly base?: { readonly snapshot: string; readonly tag: string }
  readonly conflicts: readonly IDraftConflict[]
  readonly conflictsSince?: string
  readonly blueprints: readonly { readonly id: string; readonly document: IBlueprint }[]
  readonly modules: readonly IDraftModule[]
  readonly pins: Readonly<Record<string, ILockEntry>>
  /** Reference of the checkpoint the current content was last recorded as. */
  readonly latestCheckpoint?: string
}

/** Content block of a checkpoint: blueprints, modules and the lock table. */
export type IStoredContent = {
  readonly blueprints: readonly { readonly id: string; readonly document: IBlueprint }[]
  readonly modules: readonly IDraftModule[]
  readonly pins: Readonly<Record<string, ILockEntry>>
}

/** Immutable checkpoint record; `id` is the hash of the record without `id`. */
export type ICheckpointRecord = {
  readonly id: string
  readonly seq: number
  readonly origin: CheckpointOrigin
  readonly from?: string
  readonly contentHash: string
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
  readonly snapshot?: string
  readonly sequence?: number
  readonly note: IVersionNote
  readonly at: string
}

/** One environment move `P/env/<env>/<seq>`. */
export type IReleaseRecord = {
  readonly sequence: number
  readonly kind: 'publish' | 'promote' | 'rollback'
  readonly snapshot: string
  readonly ref: string
  readonly at: string
}

/** Catalog record of an assembled or uploaded snapshot. */
export type ISnapshotMeta = {
  readonly fromCheckpoint?: string
  readonly manifest?: string
  readonly assembledBy?: string
  readonly assets?: readonly string[]
}

/** Uploaded descriptor manifest file (`descriptors.json`). */
export type IManifestFile = {
  readonly format: 1
  readonly build: string
  readonly manifest: ICapabilityManifest
  readonly descriptors: readonly IDescriptor[]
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
  readonly built?: IRemoteModuleRef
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
