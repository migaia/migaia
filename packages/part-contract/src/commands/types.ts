/**
 * TypeScript shapes of every command input and output. `ICommandTypes` lists the commands in table
 * order; JSON Schemas of the command files are checked against these types by the per-command
 * examples in the tests.
 */
import type { MaterialCategory } from '../editor-hints.ts'
import type { AuditCredential, IAuditRecord, IAuthorKind } from '../platform/audit.ts'
import type { IProjectTreeFile, ITreeDiff } from '../platform/delivery.ts'
import type { IDescriptor, IIssue } from '../types.ts'
import type {
  GrantAccess,
  InviteStatus,
  MailKind,
  PrincipalKind,
  SessionApp,
  TenantRole
} from './schema.ts'
import type {
  CheckpointOrigin,
  EnvironmentName,
  HistoryEntryKind,
  IVersionAnnotation,
  IVersionAnnotationInput,
  IVersionNote,
  IVersionNoteInput,
  RevisionLifecycle,
  VersionChangeType
} from './version.ts'

/** Page input of list commands: `limit` 1–200 (default 50), opaque `cursor` up to 512 characters. */
export type IPageInput = { readonly limit?: number; readonly cursor?: string }
/** One page of a list; `next` present means more may follow. */
export type IPage<T> = { readonly items: readonly T[]; readonly next?: string }

/** Idempotency key of write commands. */
type IKey = { readonly idempotencyKey: string }
/** Project field of project-level commands. */
type IProject = { readonly project: string }
/** Optimistic version of versioned writes. */
type IVersioned = { readonly expectedVersion: number }
/** Empty object. */
type IEmpty = Record<never, never>
/** `{ ok: true }`. */
type IOk = { readonly ok: true }
/** `{ removed: boolean }`. */
type IRemoved = { readonly removed: boolean }

/** Material scope reference. */
export type IScopeRef = { readonly level: 'tenant' | 'workspace' | 'project'; readonly id: string }
/** Grant scope: a workspace and optionally one of its projects. */
export type IGrantScopeRef = { readonly workspace: string; readonly project?: string }
/** One grant. */
export type IGrant = {
  readonly principal: string
  readonly scope: IGrantScopeRef
  readonly access: GrantAccess
}
/** One tenant membership. */
export type IMembership = {
  readonly principal: string
  readonly tenant: string
  readonly role: TenantRole
}
/** A user record. */
export type IUser = {
  readonly id: string
  readonly email: string
  readonly displayName: string
  readonly avatar?: string
  readonly defaultTenant?: string
  readonly version: number
}
/** One session in the session list; never a credential. */
export type ISessionSummary = {
  readonly publicId: string
  readonly app: SessionApp
  readonly device: string
  readonly source?: string
  readonly lastUsedSecondsAgo: number
  readonly current: boolean
  readonly project?: string
  readonly parent?: string
}
/** One tenant of the caller. */
export type ITenantSummary = {
  readonly id: string
  readonly name: string
  readonly role: TenantRole
  readonly personal: boolean
  readonly can: { readonly admin: boolean }
}
/** Result of sign-up, login and similar; the session travels in response headers. */
export type IAuthResult = { readonly user: IUser; readonly tenant?: ITenantSummary }
/** One invitation request. */
export type IInviteInput = {
  readonly email: string
  readonly role: 'admin' | 'member'
  readonly grants?: readonly { readonly scope: IGrantScopeRef; readonly access: 'read' | 'write' }[]
}
/** One invitation. */
export type IInviteSummary = {
  readonly id: string
  readonly email: string
  readonly role: string
  readonly status: InviteStatus
  readonly expired: boolean
  readonly invitedBy: string
  readonly expiresInSeconds: number
}
/** Invite link information; only `pending` reveals details. */
export type IInviteInfo =
  | {
      readonly status: 'pending'
      readonly tenantName: string
      readonly email: string
      readonly role: string
      readonly inviterName: string
      readonly expiresInSeconds: number
    }
  | { readonly status: 'expired' | 'revoked' | 'used' | 'unknown' }
/** One personal access token; never the token itself. */
export type IPersonalTokenSummary = {
  readonly id: string
  readonly label: string
  readonly scope?: IGrantScopeRef
  readonly access: 'read' | 'write'
  readonly createdAt: string
  readonly expiresInSeconds: number
  readonly lastUsedSecondsAgo?: number
}
/** Project binding of an editor session. */
export type IEditorBinding = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly access: 'read' | 'write'
}
/** One member entry. */
export type IMemberEntry = {
  readonly principal: string
  readonly kind: 'user' | 'agent'
  readonly displayName: string
  readonly email?: string
  readonly role?: TenantRole
  readonly access?: readonly GrantAccess[]
}
/** One workspace. */
/**
 * Monorepo settings of a workspace (`org.createWorkspace` `monorepo`): the npm scope of its
 * packages and the root toolchain. Fixed once the workspace exists.
 */
export type IWorkspaceMonorepoInput = {
  readonly scope: string
  readonly packageManager: string
  readonly lint?: boolean
  readonly format?: boolean
  readonly formatter?: string
  readonly typeChecker?: string
  readonly pathAliases?: readonly { readonly pattern: string; readonly target: string }[]
  readonly registries?: readonly {
    readonly scope?: string
    readonly url: string
    readonly tokenEnv?: string
  }[]
  readonly gitConfig?: readonly { readonly key: string; readonly value: string }[]
  readonly repository?: string
}
export type IWorkspaceSummary = {
  readonly id: string
  readonly title: string
  readonly description?: string
  /** Set when the workspace is a monorepo root: its package scope and package manager. */
  readonly monorepo?: { readonly scope: string; readonly packageManager: string }
  readonly can: { readonly read: boolean; readonly write: boolean; readonly admin: boolean }
}
/** A deleted workspace its admins may restore until it is purged. */
export type IDeletedWorkspace = {
  readonly id: string
  readonly title: string
  readonly purgeInSeconds: number
}
/** What a workspace holds besides live projects; a delete takes all of it along. */
export type IWorkspaceContents = {
  /** Days a deleted workspace can be restored. */
  readonly keepDays: number
  /** Projects waiting for purge. */
  readonly deletedProjects: number
  /** Materials and governance assets of the workspace itself. */
  readonly materials: number
  readonly presets: number
  /** Users and agents with access to the workspace or one of its projects. */
  readonly members: number
  /** Personal and agent tokens limited to the workspace. */
  readonly tokens: number
}
/** Editor session after redeeming a ticket. */
export type IEditorSession = {
  readonly user: { readonly id: string; readonly displayName: string }
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly access: 'read' | 'write'
}
/** One development outbox mail. */
export type IOutboxMail = {
  readonly id: string
  readonly kind: MailKind
  readonly to: string
  readonly subject: string
  readonly text: string
  readonly createdAt: string
}
/** One rule of `rules.list` with the workspace override. */
export type IRuleSetting = {
  readonly id: string
  readonly category: string
  readonly defaultSeverity: 'error' | 'warning'
  readonly adjustable: boolean
  readonly severity?: 'error' | 'warning' | 'off'
}
/** One asset (project scope only). */
export type IAsset = {
  readonly id: string
  readonly name: string
  readonly type: string
  readonly size: number
  readonly width?: number
  readonly height?: number
  readonly note?: string
  readonly createdBy: string
  readonly createdAt: string
  readonly version: number
}
/** One asset usage in the draft or an environment. */
export type IAssetUsage = {
  readonly project: string
  readonly layer: 'draft' | EnvironmentName
  readonly reference: IProjectFileReference
}
/** Environment addresses accepted by project inputs. */
type IEnvironmentInput = { readonly clientUrl?: string; readonly previewUrl?: string }
/** One project. */
export type IProjectSummary = {
  readonly id: string
  readonly title: string
  readonly environments: Readonly<
    Record<
      EnvironmentName,
      { readonly clientUrl?: string; readonly previewUrl?: string; readonly publicRead: boolean }
    >
  >
  readonly settings: { readonly saveRetention: number }
  readonly createdBy: string
  readonly archived: boolean
  readonly deleted: boolean
  readonly purgeInSeconds?: number
  /** Saved preset the project started from and its version; absent for built-in starters. */
  readonly preset?: { readonly id: string; readonly version: number }
  readonly version: number
  readonly can: {
    readonly write: boolean
    readonly publish: boolean
    readonly admin: boolean
    readonly archive: boolean
    readonly delete: boolean
  }
}
/** One principal. */
export type IPrincipal = {
  readonly id: string
  readonly title: string
  readonly kind: PrincipalKind
}
/** Scope of a material summary. */
type IMaterialScope = IScopeRef | { readonly level: 'platform' }
/** One material. */
export type IMaterialSummary = {
  readonly id: string
  readonly kind: string
  readonly category?: MaterialCategory
  readonly scope: IMaterialScope
  readonly status: 'active' | 'deprecated'
  readonly replacedBy?: string
  readonly title?: string
  readonly icon?: string
  readonly active?: string
  readonly version: number
  readonly usageCount: number
}
/** One material revision. */
export type IMaterialRevision = {
  readonly materialId: string
  readonly revision: string
  readonly lifecycle: RevisionLifecycle
  readonly origin: CheckpointOrigin
  readonly descriptor: IDescriptor
  readonly module?: { readonly name: string; readonly source: string }
  readonly note: IVersionNote
  readonly createdAt: string
}
/** Reference location of a material or asset inside a project file. */
export type IProjectFileReference = {
  readonly id: string
  readonly kind: string
  readonly file: string
  readonly address?: string
  readonly path: string
}
/** One material usage. */
export type IMaterialUsage = {
  readonly project: string
  readonly reference: IProjectFileReference
  readonly pinned?: string
}
/** Material dependency graph. */
export type IMaterialGraph = {
  readonly nodes: readonly {
    readonly id: string
    readonly kind: string
    readonly category?: MaterialCategory
    readonly scope: IMaterialScope
    readonly status: 'active' | 'deprecated'
    readonly usageCount: number
  }[]
  readonly edges: readonly {
    readonly from: string
    readonly to: string
    readonly kind: string
  }[]
  readonly truncated: boolean
}
/** History filter; times are RFC 3339. */
export type IHistoryFilter = {
  readonly tags?: readonly string[]
  readonly changeTypes?: readonly VersionChangeType[]
  readonly authors?: readonly string[]
  readonly authorKinds?: readonly IAuthorKind[]
  readonly kinds?: readonly HistoryEntryKind[]
  readonly origins?: readonly CheckpointOrigin[]
  readonly from?: string
  readonly to?: string
}
/** One history entry. */
export type IHistoryEntry = {
  readonly ref: string
  readonly kind: HistoryEntryKind
  readonly origin?: CheckpointOrigin
  readonly contentHash?: string
  readonly label?: string
  readonly env?: EnvironmentName
  readonly from?: string
  readonly note: IVersionNote
  readonly tags: readonly string[]
  readonly annotations: readonly IVersionAnnotation[]
  readonly createdAt: string
}
/** Draft state of a project (server-mode working tree). */
export type IDraftState = {
  readonly version: number
  readonly baseRev: number
  readonly treeHash: string
  readonly latestCheckpoint?: string
  readonly files: readonly IProjectTreeFile[]
  readonly environments: Partial<Record<EnvironmentName, string>>
  readonly conflicts: number
}
/** One file change submitted to `draft.save`. */
export type ITreeChangeInput = {
  readonly path: string
  readonly content?: string
  readonly remove?: boolean
}
/** Outcome of `draft.save`. */
export type ITreeChangeResult = {
  readonly ok: boolean
  readonly rev: number
  readonly treeHash: string
  readonly changed: readonly string[]
  readonly removed: readonly string[]
}
/** One release history entry pointing an environment at a build artifact. */
export type IReleaseEntry = IHistoryEntry & {
  readonly kind: 'publish' | 'promote' | 'rollback'
  readonly buildId: string
  readonly artifactHash: string
  readonly rev: number
  readonly sequence: number
}
/** Conflicts of one project. */
export type IConflictSummary = {
  readonly project: string
  readonly conflicts: number
  readonly since: string
}
/** OpenAPI import input of `material.create`. */
export type IOpenApiImport = {
  readonly document: string
  readonly format: 'json' | 'yaml'
  readonly operations: readonly string[]
  readonly id: string
}
/** Module source of a material. */
type IModuleSource = { readonly name: string; readonly source: string }
/** Working copy of a material. */
type IWorkingCopy = {
  readonly descriptor: IDescriptor
  readonly module?: IModuleSource
  readonly version: number
}
/** Catalog entry as listed by `commands.list` (structurally the `commandCatalog()` entry). */
type IListedEntry = { readonly name: string; readonly [key: string]: unknown }
/** Owner fields of `org.bootstrap`. */
type IOwnerInput = {
  readonly email: string
  readonly displayName: string
  readonly password: string
}
/** Project input fields of create and update. */
type IProjectFields = {
  readonly title?: string
  readonly description?: string
  readonly environments?: Partial<Record<EnvironmentName, IEnvironmentInput>>
}
/** Common note field. */
type INote = { readonly note: IVersionNoteInput }
/** Material create forms. */
type IMaterialCreate = IKey & { readonly scope: IScopeRef } & INote &
  (
    | { readonly descriptor: IDescriptor; readonly module?: IModuleSource }
    | { readonly openapi: IOpenApiImport }
  )
/** Annotate forms: material revision without project, project version with project. */
type IAnnotate = IKey & { readonly annotation: IVersionAnnotationInput } & (
    | { readonly ref: string }
    | { readonly project: string; readonly ref: string }
  )

/** Inputs and outputs of every command, in contract table order (the only command list). */
export type ICommandTypes = {
  'org.bootstrap': {
    input: { readonly owner: IOwnerInput; readonly tenant?: { readonly name: string } }
    output: { readonly user: IUser; readonly tenant: ITenantSummary }
  }
  'auth.signup': {
    input: {
      readonly email: string
      readonly displayName: string
      readonly password: string
      readonly inviteToken?: string
    }
    output: IAuthResult
  }
  'auth.login': {
    input: { readonly email: string; readonly password: string }
    output: IAuthResult
  }
  'auth.logout': { input: IKey; output: IOk }
  'auth.requestPasswordReset': { input: { readonly email: string }; output: IOk }
  'auth.resetPassword': {
    input: { readonly token: string; readonly password: string }
    output: { readonly user: IUser }
  }
  'auth.inviteInfo': { input: { readonly token: string }; output: IInviteInfo }
  'auth.me': {
    input: IEmpty
    output: {
      readonly user: IUser
      readonly tenants: readonly ITenantSummary[]
      /** Present only when the user chose a default tenant and is still a member of it. */
      readonly defaultTenant?: string
      readonly editor?: IEditorBinding
    }
  }
  'auth.updateProfile': {
    input: IKey & IVersioned & { readonly displayName?: string; readonly avatar?: string | null }
    output: { readonly user: IUser }
  }
  'auth.requestEmailChange': {
    input: IKey & { readonly newEmail: string; readonly currentPassword: string }
    output: { readonly ok: true; readonly expiresInSeconds: number }
  }
  'auth.confirmEmailChange': {
    input: { readonly token: string }
    output: { readonly email: string }
  }
  'auth.changePassword': {
    input: IKey & { readonly currentPassword: string; readonly newPassword: string }
    output: IOk
  }
  'auth.listSessions': { input: IPageInput; output: IPage<ISessionSummary> }
  'auth.revokeSession': { input: IKey & { readonly publicId: string }; output: IRemoved }
  'auth.revokeOtherSessions': { input: IKey; output: { readonly removed: number } }
  'auth.setDefaultTenant': {
    input: IKey & { readonly tenant: string }
    output: { readonly defaultTenant: string }
  }
  'org.createTenant': {
    input: IKey & { readonly name: string }
    output: { readonly tenant: ITenantSummary }
  }
  'org.acceptInvite': {
    input: IKey & { readonly token: string }
    output: {
      readonly tenant: { readonly id: string; readonly name: string }
      readonly role: TenantRole
      readonly grants: readonly IGrant[]
      readonly skipped: readonly { readonly index: number; readonly reason: 'scope-missing' }[]
    }
  }
  'editor.redeem': { input: { readonly ticket: string }; output: IEditorSession }
  'dev.outbox': { input: IPageInput & { readonly to?: string }; output: IPage<IOutboxMail> }
  'org.leaveTenant': { input: IKey; output: IOk }
  'org.deleteTenant': { input: { readonly confirm: string }; output: IOk }
  'org.renameTenant': {
    input: IKey & { readonly name: string }
    output: { readonly tenant: ITenantSummary }
  }
  'org.invite': {
    input: IKey & { readonly invites: readonly IInviteInput[] }
    output: { readonly invites: readonly IInviteSummary[] }
  }
  'org.resendInvite': {
    input: IKey & { readonly invite: string }
    output: { readonly invite: IInviteSummary }
  }
  'org.revokeInvite': {
    input: IKey & { readonly invite: string }
    output: { readonly invite: IInviteSummary }
  }
  'org.listInvites': {
    input: IPageInput & { readonly status?: InviteStatus }
    output: IPage<IInviteSummary>
  }
  'org.members': {
    input: IPageInput & { readonly scope?: IGrantScopeRef }
    output: IPage<IMemberEntry>
  }
  'org.setMemberRole': {
    input: IKey & { readonly principal: string; readonly role: TenantRole }
    output: { readonly membership: IMembership }
  }
  'org.removeMember': { input: IKey & { readonly principal: string }; output: IRemoved }
  'org.createPrincipal': {
    input: IKey & { readonly title: string }
    output: { readonly principal: IPrincipal }
  }
  'org.issueToken': {
    input: {
      readonly principal: string
      readonly label: string
      readonly scope?: IGrantScopeRef
      readonly expiresInDays: number
    }
    output: { readonly tokenId: string; readonly token: string; readonly expiresInSeconds: number }
  }
  'auth.createPersonalToken': {
    input: {
      readonly label: string
      readonly scope?: IGrantScopeRef
      readonly access: 'read' | 'write'
      readonly expiresInDays: number
    }
    output: { readonly id: string; readonly token: string; readonly expiresInSeconds: number }
  }
  'auth.listPersonalTokens': { input: IPageInput; output: IPage<IPersonalTokenSummary> }
  'auth.revokePersonalToken': { input: IKey & { readonly id: string }; output: IRemoved }
  'org.createWorkspace': {
    input: IKey & {
      readonly id: string
      readonly title: string
      readonly description?: string
      readonly monorepo?: IWorkspaceMonorepoInput
    }
    output: { readonly workspace: IWorkspaceSummary }
  }
  'org.listWorkspaces': { input: IPageInput; output: IPage<IWorkspaceSummary> }
  'org.grant': { input: IKey & IGrant; output: { readonly grant: IGrant } }
  'org.revoke': { input: IKey & IGrant; output: IRemoved }
  'org.updateWorkspace': {
    input: IKey & { readonly title?: string; readonly description?: string }
    output: { readonly workspace: IWorkspaceSummary }
  }
  'org.deleteWorkspace': { input: { readonly confirm: string }; output: IOk }
  'org.workspaceContents': { input: IEmpty; output: IWorkspaceContents }
  'org.listDeletedWorkspaces': {
    input: IEmpty
    output: { readonly items: readonly IDeletedWorkspace[] }
  }
  'org.restoreWorkspace': {
    input: IKey & { readonly id: string }
    output: { readonly workspace: IWorkspaceSummary }
  }
  'org.setRuleSeverity': {
    input: IKey & {
      readonly rule: string
      readonly severity: 'error' | 'warning' | 'off' | 'default'
    }
    output: { readonly rule: string; readonly severity: 'error' | 'warning' | 'off' | 'default' }
  }
  'commands.list': {
    input: { readonly scope?: IGrantScopeRef }
    output: { readonly commands: readonly IListedEntry[] }
  }
  'rules.list': { input: IEmpty; output: { readonly rules: readonly IRuleSetting[] } }
  'org.listProjects': {
    input: IPageInput & { readonly includeArchived?: boolean; readonly deleted?: boolean }
    output: IPage<IProjectSummary>
  }
  'org.createProject': {
    input: IKey &
      IProjectFields & { readonly id: string; readonly title: string; readonly preset?: string }
    output: { readonly project: IProjectSummary }
  }
  'org.updateProject': {
    input: IKey &
      IProject &
      IVersioned &
      IProjectFields & { readonly settings?: { readonly saveRetention?: number } }
    output: { readonly project: IProjectSummary }
  }
  'org.archiveProject': { input: IKey & IProject; output: { readonly project: IProjectSummary } }
  'org.unarchiveProject': { input: IKey & IProject; output: { readonly project: IProjectSummary } }
  'org.deleteProject': {
    input: IKey & IProject & { readonly confirm: string }
    output: { readonly project: IProjectSummary; readonly purgeInSeconds: number }
  }
  'org.restoreProject': { input: IKey & IProject; output: { readonly project: IProjectSummary } }
  'editor.launch': {
    input: IProject
    output: { readonly url: string; readonly expiresInSeconds: number }
  }
  'material.list': {
    input: IPageInput & {
      readonly project?: string
      readonly category?: MaterialCategory
      readonly kind?: string
      readonly status?: 'active' | 'deprecated'
      readonly query?: string
    }
    output: IPage<IMaterialSummary>
  }
  'material.get': {
    input: { readonly id: string; readonly revision?: string; readonly project?: string }
    output: {
      readonly material: IMaterialSummary
      readonly revision: IMaterialRevision
      readonly workingCopy?: IWorkingCopy
    }
  }
  'material.history': {
    input: IPageInput & { readonly id: string; readonly filter?: IHistoryFilter }
    output: IPage<IHistoryEntry>
  }
  'material.usages': {
    input: IPageInput & { readonly id: string; readonly project?: string }
    output: IPage<IMaterialUsage>
  }
  'material.graph': {
    input: {
      readonly root?: string
      readonly depth?: number
      readonly project?: string
      readonly maxNodes?: number
    }
    output: { readonly graph: IMaterialGraph }
  }
  'material.create': {
    input: IMaterialCreate
    output: { readonly material: IMaterialSummary; readonly revision: IMaterialRevision }
  }
  'material.saveDraft': {
    input: IKey &
      IVersioned & {
        readonly id: string
        readonly descriptor: IDescriptor
        readonly module?: IModuleSource
      }
    output: { readonly version: number }
  }
  'material.revise': {
    input: IKey &
      IVersioned &
      INote & {
        readonly id: string
        readonly descriptor?: IDescriptor
        readonly module?: IModuleSource
      }
    output: { readonly revision: IMaterialRevision }
  }
  'material.activate': {
    input: IKey & IVersioned & INote & { readonly id: string; readonly revision: string }
    output: { readonly material: IMaterialSummary }
  }
  'material.deprecate': {
    input: IKey & IVersioned & INote & { readonly id: string; readonly replacedBy?: string }
    output: { readonly revision: IMaterialRevision }
  }
  'material.restore': {
    input: IKey & IVersioned & INote & { readonly id: string; readonly revision: string }
    output: { readonly backup?: string; readonly restore: string; readonly version: number }
  }
  'material.proposeNative': {
    input: IKey &
      INote & {
        readonly kind: 'part' | 'event-source' | 'modifier' | 'renderer'
        readonly id: string
        readonly descriptor: IDescriptor
      }
    output: { readonly files: readonly { readonly path: string; readonly text: string }[] }
  }
  'draft.get': { input: IProject; output: { readonly draft: IDraftState } }
  'draft.save': {
    input: IKey &
      IProject &
      IVersioned & {
        readonly changes: readonly ITreeChangeInput[]
        readonly note?: IVersionNoteInput
        readonly label?: string
      }
    output: {
      readonly draftVersion: number
      readonly checkpoint?: string
      readonly result: ITreeChangeResult
    }
  }
  'draft.resolve': {
    input: IKey &
      IProject &
      IVersioned & {
        readonly resolutions: readonly {
          readonly key: string
          readonly pointer: string
          readonly choice: 'ours' | 'theirs' | 'value'
          readonly value?: unknown
        }[]
      }
    output: { readonly draftVersion: number; readonly remaining: number }
  }
  'draft.pin': {
    input: IKey &
      IProject &
      IVersioned & {
        readonly pins: readonly { readonly materialId: string; readonly revision: string }[]
      }
    output: { readonly draftVersion: number; readonly issues: readonly IIssue[] }
  }
  'draft.checkpoint': {
    input: IKey & IProject & IVersioned & INote & { readonly label: string }
    output: { readonly checkpoint: string }
  }
  'draft.history': {
    input: IProject & IPageInput & { readonly filter?: IHistoryFilter }
    output: IPage<IHistoryEntry>
  }
  'draft.diff': {
    input: IProject & { readonly from: string; readonly to: string }
    output: { readonly diff: ITreeDiff }
  }
  'draft.restore': {
    input: IKey & IProject & IVersioned & INote & { readonly ref: string }
    output: { readonly backup?: string; readonly restore: string; readonly draftVersion: number }
  }
  'draft.conflicts': { input: IPageInput; output: IPage<IConflictSummary> }
  'history.annotate': { input: IAnnotate; output: { readonly annotation: IVersionAnnotation } }
  'release.publish': {
    input: IKey & IProject & INote & { readonly env: EnvironmentName; readonly from?: string }
    output: { readonly release: IReleaseEntry }
  }
  'release.promote': {
    input: IKey &
      IProject &
      INote & { readonly from: EnvironmentName; readonly to: EnvironmentName }
    output: { readonly release: IReleaseEntry }
  }
  'release.rollback': {
    input: IKey & IProject & INote & { readonly env: EnvironmentName; readonly to: string }
    output: { readonly release: IReleaseEntry }
  }
  'release.setPublicRead': {
    input: IKey & IProject & { readonly env: EnvironmentName; readonly public: boolean }
    output: { readonly env: EnvironmentName; readonly public: boolean }
  }
  'release.history': {
    input: IProject & IPageInput & { readonly env?: EnvironmentName }
    output: IPage<IReleaseEntry>
  }
  'asset.list': {
    input: IProject & IPageInput & { readonly type?: string; readonly query?: string }
    output: IPage<IAsset>
  }
  'asset.get': {
    input: IProject & { readonly id: string }
    output: { readonly asset: IAsset; readonly ref: string }
  }
  'asset.describe': {
    input: IKey &
      IProject &
      IVersioned & { readonly id: string; readonly name?: string; readonly note?: string }
    output: { readonly asset: IAsset }
  }
  'asset.replace': {
    input: IKey & IProject & IVersioned & INote & { readonly from: string; readonly to: string }
    output: {
      readonly draftVersion: number
      readonly checkpoint?: string
      readonly changed: readonly {
        readonly file: string
        readonly pointer: string
      }[]
    }
  }
  'asset.usages': {
    input: IProject & IPageInput & { readonly id: string }
    output: IPage<IAssetUsage>
  }
  'asset.delete': {
    input: IKey & IProject & { readonly id: string; readonly force?: boolean }
    output: { readonly deleted: boolean; readonly usages: number; readonly retained: boolean }
  }
  'preview.url': {
    input: IProject & { readonly env?: EnvironmentName }
    output: { readonly url: string | null }
  }
  'audit.list': {
    input: IPageInput & {
      readonly project?: string
      readonly principal?: string
      readonly source?: IAuthorKind
      readonly credential?: AuditCredential
      readonly command?: string
      readonly from?: string
      readonly to?: string
    }
    output: IPage<IAuditRecord>
  }
}

/** Name of one command. */
export type ICommandName = keyof ICommandTypes
/** Input type of a command. */
export type ICommandInput<N extends ICommandName> = ICommandTypes[N]['input']
/** Output type of a command. */
export type ICommandOutput<N extends ICommandName> = ICommandTypes[N]['output']
