import type { AuditCredential } from '@migaia/part-contract'
import type { IWorkspaceMonorepo } from '../toolchain-input.ts'
import type {
  GrantAccess,
  InviteStatus,
  MailKind,
  SessionApp,
  TenantRole
} from '@migaia/part-contract/commands'
import type { IPartCatalogErrorCode } from '../error-code.ts'
import type { ICatalogKv } from '../store.ts'

/** Project lifecycle state as identity needs it; archived projects stay visible. */
export const ProjectFactState = {
  active: 'active',
  archived: 'archived',
  deleted: 'deleted'
} as const
export type ProjectFactState = keyof typeof ProjectFactState

/** Facts identity reads about one project; never the record itself. */
export type IProjectFact = {
  readonly id: string
  readonly createdBy: string
  readonly state: ProjectFactState
}

/**
 * Port implemented by catalog-org and injected at startup; reads run inside the caller's
 * transaction.
 */
export type IProjectFacts = {
  /**
   * One project, or undefined when it does not exist (project ids are unique only within a
   * workspace).
   */
  get(
    tx: ICatalogKv,
    tenant: string,
    workspace: string,
    project: string
  ): Promise<IProjectFact | undefined>
  /** One key-ordered page of a workspace's projects; `deleted: false` omits deleted ones. */
  list(
    tx: ICatalogKv,
    tenant: string,
    workspace: string,
    page: { readonly deleted: boolean; readonly cursor?: string; readonly limit: number }
  ): Promise<{ readonly items: readonly IProjectFact[]; readonly cursor?: string }>
}

/**
 * Stored user principal. `defaultTenant` and `avatar` are optional account settings;
 * `defaultTenant` exists only after the user chose one with `auth.setDefaultTenant`.
 */
export type IUserRecord = {
  readonly id: string
  readonly kind: 'user'
  readonly email: string
  readonly emailKey: string
  readonly displayName: string
  readonly passwordHash: string
  readonly createdAt: string
  readonly version: number
  readonly avatar?: string
  readonly defaultTenant?: string
}

/** Stored team tenant principal (a promoted personal tenant keeps the user's id). */
export type IOrgRecord = {
  readonly id: string
  readonly kind: 'org'
  readonly name: string
  readonly createdBy: string
  readonly createdAt: string
  readonly version: number
}

/** Stored agent principal; an agent belongs to exactly one tenant. */
export type IAgentRecord = {
  readonly id: string
  readonly kind: 'agent'
  readonly tenant: string
  readonly title: string
  readonly createdBy: string
  readonly createdAt: string
  readonly version: number
}

/** Workspace or project reference of grants and token narrowing. */
export type IScopeShape = { readonly workspace: string; readonly project?: string }

/** Stored agent token, found by the hash of the secret. */
export type IAgentTokenRecord = {
  readonly id: string
  readonly agent: string
  readonly tenant: string
  readonly label: string
  readonly scope?: IScopeShape
  readonly createdAt: string
  readonly expiresAt: string
}

/** Stored personal access token, found by the hash of the secret. */
export type IPersonalTokenRecord = {
  readonly id: string
  readonly user: string
  readonly tenant: string
  readonly label: string
  readonly scope?: IScopeShape
  readonly access: 'read' | 'write'
  readonly createdAt: string
  readonly expiresAt: string
  readonly lastUsedAt?: string
}

/** Workspace record; `ruleSeverity` is the catalog's rule setting stored on this record. */
export type IWorkspaceRecord = {
  readonly id: string
  readonly title: string
  readonly description?: string
  readonly createdBy: string
  readonly createdAt: string
  readonly updatedAt: string
  readonly ruleSeverity?: Readonly<Record<string, 'error' | 'warning' | 'off'>>
  /** Set when the workspace is a monorepo root; fixed when the workspace is created. */
  readonly monorepo?: IWorkspaceMonorepo
  readonly version: number
}

/** Record of a deleted workspace: the workspace record with its delete marks. */
export type IDeletedWorkspaceRecord = IWorkspaceRecord & {
  readonly deletedAt: string
  readonly deletedBy: string
  readonly purgeAt: string
}

/** Membership of one principal in a team tenant. */
export type IMembership = {
  readonly role: TenantRole
  readonly joinedAt: string
  readonly invitedBy?: string
  readonly version: number
}

/** Access values one principal holds on one scope. */
export type IGrantRecord = {
  readonly access: readonly GrantAccess[]
  readonly grantedBy: string
  readonly at: string
}

/** Pre-granted scope of an invite. */
export type IInviteGrant = { readonly scope: IScopeShape; readonly access: 'read' | 'write' }

/** Stored invite; `expired` is derived from `expiresAt`, never stored. */
export type IInviteRecord = {
  readonly id: string
  readonly tenant: string
  readonly email: string
  readonly emailKey: string
  readonly role: 'admin' | 'member'
  readonly grants: readonly IInviteGrant[]
  readonly invitedBy: string
  readonly tokenHash: string
  readonly expiresAt: string
  readonly status: InviteStatus
  readonly createdAt: string
  readonly updatedAt: string
  readonly version: number
}

/** Stored session; only its SHA-256 is the key. `bound` and `parent` only on editor sessions. */
export type ISessionRecord = {
  readonly user: string
  readonly app: SessionApp
  readonly origin: string
  readonly parent?: string
  readonly bound?: { readonly tenant: string; readonly workspace: string; readonly project: string }
  readonly device: string
  readonly source: string
  readonly createdAt: string
  readonly expiresAt: string
  readonly slidAt: string
}

/** Stored editor entry ticket (60 seconds, read once). */
export type ITicketRecord = {
  readonly user: string
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly origin: string
  readonly parent: string
  readonly expiresAt: string
}

/** Stored password reset token. */
export type IResetRecord = { readonly user: string; readonly expiresAt: string }

/** One mail; only one-time links, never other secrets. */
export type IMailMessage = {
  readonly to: string
  readonly kind: MailKind
  readonly subject: string
  readonly text: string
  readonly link?: string
}

/** Mail port; the only implementation in this stage is the local outbox. */
export type IMailer = { send(message: IMailMessage, signal: AbortSignal): Promise<void> }

/** Kind of the resolved caller: nobody, a human user, an agent, or only an app client. */
export const PrincipalSort = { none: 'none', user: 'user', agent: 'agent', app: 'app' } as const
export type PrincipalSort = keyof typeof PrincipalSort

/**
 * Result of `principalOf`: who calls, with which credential, and which forwarded client facts were
 * accepted. Secrets never appear; `credentialHash` is the SHA-256 used for rate limits.
 */
export type IResolvedPrincipal = {
  readonly sort: PrincipalSort
  /** User or agent id; empty for `none` and `app`. */
  readonly id: string
  /** Display name for audit records. */
  readonly actor: string
  readonly credential?: AuditCredential
  /** Public id of the credential record (token id, or first 8 hex of the session hash). */
  readonly credentialId?: string
  readonly credentialHash?: string
  /** The session behind a `Session` credential. */
  readonly session?: { readonly hash: string; readonly record: ISessionRecord }
  readonly agentToken?: IAgentTokenRecord
  readonly personalToken?: IPersonalTokenRecord
  /** App of a valid app client credential (TS-Authorization, or TS-App-Client matching the session). */
  readonly appClient?: SessionApp
  /** Tenant cross-tenant refusals are audited into; absent when the caller has none. */
  readonly homeTenant?: string
  /** Client address: forwarded only with a valid app client credential, else the connection. */
  readonly address: string
  /** Forwarded browser user agent (200 code points), or empty. */
  readonly device: string
  /** Request `Origin`, or null. */
  readonly origin: string | null
  /** Seconds to send as `TS-Session-Max-Age` after a slide. */
  readonly slidMaxAge?: number
  /** True when a presented session was invalid; the exit sends `TS-Session-Clear`. */
  readonly sessionInvalid?: boolean
}

/** Ok, or the code the engine throws: SCOPE_NOT_FOUND (invisible) | AUTH_FORBIDDEN | AUTH_REQUIRED. */
export type IPermissionResult =
  | { readonly ok: true }
  | { readonly ok: false; readonly code: IPartCatalogErrorCode }
