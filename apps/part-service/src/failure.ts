import { ERROR_SOURCE, PartCatalogErrorCode, type IPartCatalogErrorCode } from './error-code.ts'
import { CatalogText, CommandText, IdentityText, OrgText } from './text.ts'

/** Where a failure audit goes: a tenant scope, one user's account audit, or nowhere. */
export type IAuditScope =
  | { readonly tenant: string; readonly workspace?: string; readonly project?: string }
  | { readonly account: string }

/** HTTP status of every code; codes that only fail startup map to 500. */
const STATUS: Readonly<Record<IPartCatalogErrorCode, number>> = {
  AUTH_REQUIRED: 401,
  AUTH_FORBIDDEN: 403,
  RATE_LIMITED: 429,
  CONTENT_HASH_MISMATCH: 422,
  ARTIFACT_NOT_FOUND: 404,
  ENV_UNPUBLISHED: 404,
  REQUEST_INVALID: 404,
  SCOPE_NOT_FOUND: 404,
  COMMAND_UNKNOWN: 404,
  COMMAND_INPUT_INVALID: 422,
  COMMAND_AGENT_FORBIDDEN: 403,
  PROVENANCE_FORBIDDEN: 422,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_KEY_REUSED: 409,
  VERSION_CONFLICT: 409,
  COMMAND_DEADLINE: 504,
  COMMAND_HANDLER_DUPLICATE: 500,
  COMMAND_HANDLER_MISSING: 500,
  PROJECT_ARCHIVED: 409,
  CREDENTIALS_INVALID: 401,
  LOGIN_LOCKED: 429,
  EMAIL_TAKEN: 409,
  ORIGIN_REJECTED: 403,
  RESET_LINK_INVALID: 410,
  INVITE_INVALID: 410,
  INVITE_EMAIL_MISMATCH: 409,
  INVITE_PENDING: 409,
  MEMBER_EXISTS: 409,
  MEMBER_NOT_FOUND: 404,
  LAST_OWNER: 409,
  GRANT_INVALID: 422,
  PRINCIPAL_KIND_INVALID: 422,
  TICKET_INVALID: 404,
  EMAIL_CHANGE_LINK_INVALID: 410,
  AVATAR_INVALID: 422,
  TENANT_PERSONAL: 409,
  TENANT_NOT_EMPTY: 409,
  WORKSPACE_NOT_EMPTY: 409,
  WORKSPACE_DELETED: 409,
  MAILER_UNAVAILABLE: 503,
  BOOTSTRAP_REJECTED: 409,
  ROLE_INVALID: 422,
  WORKSPACE_EXISTS: 409,
  VERSION_NOT_FOUND: 404,
  VERSION_LABEL_TAKEN: 409,
  VERSION_NOTE_INVALID: 422,
  MATERIAL_EXISTS: 409,
  MATERIAL_NOT_FOUND: 404,
  MATERIAL_ID_INVALID: 422,
  MATERIAL_REVISION_HIDDEN: 422,
  MANIFEST_MISSING: 409,
  PUBLISH_REJECTED: 422,
  RULE_LOCKED: 422,
  RESOURCE_IMPORT_REJECTED: 422,
  ASSET_TYPE_UNSUPPORTED: 415,
  ASSET_TOO_LARGE: 413,
  PROJECT_EXISTS: 409,
  ASSET_NOT_FOUND: 404,
  PRINCIPAL_ID_EXHAUSTED: 500,
  PROJECT_REVISION_CONFLICT: 409,
  PROJECT_CHECK_FAILED: 422,
  PROJECT_DIR_REQUIRED: 400,
  BUILD_FAILED: 422,
  ENV_NO_PREVIOUS_BUILD: 409,
  COPY_FAILED: 500,
  POLICY_REFUSED: 403,
  LINK_CODE_EXPIRED: 410,
  LINK_CODE_CONSUMED: 409
}

/** Fixed message of every code; messages never carry request values. */
const MESSAGE: Readonly<Record<IPartCatalogErrorCode, string>> = {
  AUTH_REQUIRED: CatalogText.authRequired,
  AUTH_FORBIDDEN: CatalogText.authForbidden,
  RATE_LIMITED: CatalogText.rateLimited,
  CONTENT_HASH_MISMATCH: CatalogText.contentHashMismatch,
  ARTIFACT_NOT_FOUND: CatalogText.artifactNotFound,
  ENV_UNPUBLISHED: CatalogText.requestInvalid,
  REQUEST_INVALID: CatalogText.requestInvalid,
  SCOPE_NOT_FOUND: CommandText.scopeNotFound,
  COMMAND_UNKNOWN: CommandText.commandUnknown,
  COMMAND_INPUT_INVALID: CommandText.commandInputInvalid,
  COMMAND_AGENT_FORBIDDEN: CommandText.commandAgentForbidden,
  PROVENANCE_FORBIDDEN: CommandText.provenanceForbidden,
  IDEMPOTENCY_KEY_REQUIRED: CommandText.idempotencyKeyRequired,
  IDEMPOTENCY_KEY_REUSED: CommandText.idempotencyKeyReused,
  VERSION_CONFLICT: CommandText.versionConflict,
  COMMAND_DEADLINE: CommandText.commandDeadline,
  COMMAND_HANDLER_DUPLICATE: CommandText.commandUnknown,
  COMMAND_HANDLER_MISSING: CommandText.commandUnknown,
  PROJECT_ARCHIVED: CommandText.projectArchived,
  CREDENTIALS_INVALID: IdentityText.credentialsInvalid,
  LOGIN_LOCKED: IdentityText.loginLocked,
  EMAIL_TAKEN: IdentityText.emailTaken,
  ORIGIN_REJECTED: IdentityText.originRejected,
  RESET_LINK_INVALID: IdentityText.resetLinkInvalid,
  INVITE_INVALID: IdentityText.inviteInvalid,
  INVITE_EMAIL_MISMATCH: IdentityText.inviteEmailMismatch,
  INVITE_PENDING: IdentityText.invitePending,
  MEMBER_EXISTS: IdentityText.memberExists,
  MEMBER_NOT_FOUND: IdentityText.memberNotFound,
  LAST_OWNER: IdentityText.lastOwner,
  GRANT_INVALID: IdentityText.grantInvalid,
  PRINCIPAL_KIND_INVALID: IdentityText.principalKindInvalid,
  TICKET_INVALID: IdentityText.ticketInvalid,
  EMAIL_CHANGE_LINK_INVALID: IdentityText.emailChangeLinkInvalid,
  AVATAR_INVALID: IdentityText.avatarInvalid,
  TENANT_PERSONAL: IdentityText.tenantPersonal,
  TENANT_NOT_EMPTY: IdentityText.tenantNotEmpty,
  WORKSPACE_NOT_EMPTY: IdentityText.workspaceNotEmpty,
  MAILER_UNAVAILABLE: IdentityText.mailerUnavailable,
  BOOTSTRAP_REJECTED: IdentityText.bootstrapRejected,
  ROLE_INVALID: IdentityText.roleInvalid,
  WORKSPACE_EXISTS: IdentityText.workspaceExists,
  WORKSPACE_DELETED: IdentityText.workspaceDeleted,
  VERSION_NOT_FOUND: OrgText.versionNotFound,
  VERSION_LABEL_TAKEN: OrgText.versionLabelTaken,
  VERSION_NOTE_INVALID: OrgText.versionNoteInvalid,
  MATERIAL_EXISTS: OrgText.materialExists,
  MATERIAL_NOT_FOUND: OrgText.materialNotFound,
  MATERIAL_ID_INVALID: OrgText.materialIdInvalid,
  MATERIAL_REVISION_HIDDEN: OrgText.materialRevisionHidden,
  MANIFEST_MISSING: OrgText.manifestMissing,
  PUBLISH_REJECTED: OrgText.publishRejected,
  RULE_LOCKED: OrgText.ruleLocked,
  RESOURCE_IMPORT_REJECTED: OrgText.resourceImportRejected,
  ASSET_TYPE_UNSUPPORTED: OrgText.assetTypeUnsupported,
  ASSET_TOO_LARGE: OrgText.assetTooLarge,
  PROJECT_EXISTS: OrgText.projectExists,
  ASSET_NOT_FOUND: OrgText.assetNotFound,
  PRINCIPAL_ID_EXHAUSTED: IdentityText.principalIdExhausted,
  PROJECT_REVISION_CONFLICT: CatalogText.projectRevisionConflict,
  PROJECT_CHECK_FAILED: CatalogText.projectCheckFailed,
  PROJECT_DIR_REQUIRED: CatalogText.projectDirRequired,
  BUILD_FAILED: CatalogText.buildFailed,
  ENV_NO_PREVIOUS_BUILD: CatalogText.envNoPreviousBuild,
  COPY_FAILED: CatalogText.copyFailed,
  POLICY_REFUSED: CatalogText.policyRefused,
  LINK_CODE_EXPIRED: CatalogText.linkCodeExpired,
  LINK_CODE_CONSUMED: CatalogText.linkCodeConsumed
}

/** Resolved principal recorded in audit entries when a public command resolves its own user. */
export type IAuditPrincipal = {
  readonly id: string
  readonly actor: string
}

/** Options of one failure: extra body fields, the original error and the failure audit target. */
export type IFailureOptions = {
  readonly extra?: Readonly<Record<string, unknown>>
  readonly cause?: unknown
  readonly audit?: IAuditScope
  /** Resolved user principal for failure audits on public account commands. */
  readonly auditPrincipal?: IAuditPrincipal
  readonly headers?: Readonly<Record<string, string>>
  /**
   * Commit the handler's writes made so far, then answer with this refusal. Only for refusals that
   * must leave a trace (a failed sign-in counter, a consumed one-time link).
   */
  readonly keepWrites?: boolean
  /** HTTP status when it differs from the code's default (`REQUEST_INVALID` is 400 or 404). */
  readonly status?: number
}

/**
 * A coded refusal thrown by the engine, identity and handlers; the exits turn it into the error
 * body `{ error: { source, code, message }, ...extra }`. The original error, when any, stays on
 * `cause`.
 */
export class CatalogFailure extends Error {
  /** HTTP status of the code. */
  readonly status: number
  /** Catalog error code. */
  readonly code: IPartCatalogErrorCode
  /** Error domain, as every coded error carries it. */
  readonly source: typeof ERROR_SOURCE = ERROR_SOURCE
  /** Extra body fields (`issues`, `retryAfterSeconds`, …). */
  readonly extra: Readonly<Record<string, unknown>>
  /** Where the failure audit goes when the thrower knows better than the engine. */
  readonly audit: IAuditScope | undefined
  /** Resolved user principal for failure audits on public account commands. */
  readonly auditPrincipal: IAuditPrincipal | undefined
  /** Response headers that travel with the error (`Retry-After`, `TS-Session-Clear`). */
  readonly headers: Readonly<Record<string, string>>
  /** Whether the engine commits the writes made before this refusal. */
  readonly keepWrites: boolean

  /** Captures one coded refusal with its fixed message. */
  constructor(code: IPartCatalogErrorCode, options: IFailureOptions = {}) {
    super(MESSAGE[code], options.cause === undefined ? undefined : { cause: options.cause })
    this.status = options.status ?? STATUS[code]
    this.code = code
    this.extra = options.extra ?? {}
    this.audit = options.audit
    this.auditPrincipal = options.auditPrincipal
    this.headers = options.headers ?? {}
    this.keepWrites = options.keepWrites === true
  }
}

/** True for a coded catalog refusal. */
export function isCatalogFailure(error: unknown): error is CatalogFailure {
  return error instanceof CatalogFailure
}

/** Error body of a refusal; identical refusals give identical bodies. */
export function failureBody(failure: CatalogFailure): Record<string, unknown> {
  return {
    error: { source: ERROR_SOURCE, code: failure.code, message: failure.message },
    ...failure.extra
  }
}

/** Shorthand used across identity and the engine. */
export const Code = PartCatalogErrorCode
