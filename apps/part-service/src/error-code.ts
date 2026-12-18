/** Stable error domain of the catalog service; it names the service role, not a package path. */
export const ERROR_SOURCE = 'part.catalog'

/** The single declaration site for `part.catalog` error codes, returned in HTTP error bodies. */
export const PartCatalogErrorCode = {
  /**
   * The request carries no credential, an unknown or expired credential, or only an app client
   * credential where a user is needed (HTTP 401). Sign in again or send a valid token.
   */
  authRequired: 'AUTH_REQUIRED',
  /**
   * The credential is valid but its kind, app or role does not allow this command or route on a
   * visible scope (HTTP 403). Use a credential that has the needed access.
   */
  authForbidden: 'AUTH_FORBIDDEN',
  /**
   * More than 60 writes in one minute for one credential, or too many sign-ups for one address or
   * email (HTTP 429). Retry later.
   */
  rateLimited: 'RATE_LIMITED',
  /**
   * Uploaded bytes do not match their declared SHA-256 content hash (HTTP 422). Recompute the hash
   * and retry.
   */
  contentHashMismatch: 'CONTENT_HASH_MISMATCH',
  /** Requested build artifact or build id does not exist or has no succeeded artifact (HTTP 404). */
  artifactNotFound: 'ARTIFACT_NOT_FOUND',
  /** The environment has no published build yet (HTTP 404). Publish one first. */
  envUnpublished: 'ENV_UNPUBLISHED',
  /** The request does not match any route or has an unreadable body (HTTP 400 or 404). */
  requestInvalid: 'REQUEST_INVALID',
  /**
   * The tenant, workspace or project does not exist, is not visible to the caller, or the
   * credential belongs to another tenant (HTTP 404); the body never tells these apart. Check the
   * path or ask for access.
   */
  scopeNotFound: 'SCOPE_NOT_FOUND',
  /**
   * No command of that name exists on this exit, or the service is not configured for it (a
   * development command outside `--dev`, `editor.launch` without an editor origin) (HTTP 404).
   */
  commandUnknown: 'COMMAND_UNKNOWN',
  /**
   * The command input does not match its schema (HTTP 422); `issues` lists the field paths. Fix the
   * input; the original contract failure, when any, is on `cause`.
   */
  commandInputInvalid: 'COMMAND_INPUT_INVALID',
  /** An agent called a command outside the agent allow list (HTTP 403). Ask a human to run it. */
  commandAgentForbidden: 'COMMAND_AGENT_FORBIDDEN',
  /**
   * A write input carries `authorKind` at the top level, in `provenance` or in `note` (HTTP 422).
   * The server derives authorship from the credential; drop the field.
   */
  provenanceForbidden: 'PROVENANCE_FORBIDDEN',
  /** A write command that requires an idempotency key was sent without one (HTTP 400). */
  idempotencyKeyRequired: 'IDEMPOTENCY_KEY_REQUIRED',
  /**
   * The idempotency key was already used by this caller for a different command or input (HTTP
   * 409). Use a new key for a new request.
   */
  idempotencyKeyReused: 'IDEMPOTENCY_KEY_REUSED',
  /** The optimistic version in the input is not the stored version (HTTP 409). Reload and retry. */
  versionConflict: 'VERSION_CONFLICT',
  /** The command did not reach its commit point before its deadline (HTTP 504). Retry later. */
  commandDeadline: 'COMMAND_DEADLINE',
  /**
   * Startup found two handlers for one command name or a handler for a name the contract does not
   * define; the service does not start. Remove the duplicate registration.
   */
  commandHandlerDuplicate: 'COMMAND_HANDLER_DUPLICATE',
  /**
   * Startup found a contract command without a handler; the service does not start. Register the
   * handler (development commands may be missing outside `--dev`).
   */
  commandHandlerMissing: 'COMMAND_HANDLER_MISSING',
  /**
   * A write command targets an archived or deleted project (HTTP 409). Unarchive or restore the
   * project first.
   */
  projectArchived: 'PROJECT_ARCHIVED',
  /** Sign-in failed: the email is unknown or the password is wrong; both answer alike (HTTP 401). */
  credentialsInvalid: 'CREDENTIALS_INVALID',
  /**
   * Too many failed sign-ins for one email (`sign-in` rules) lock it; the body carries
   * `retryAfterSeconds` (HTTP 429). Wait, or reset the password.
   */
  loginLocked: 'LOGIN_LOCKED',
  /** The email already belongs to an account (HTTP 409). Sign in instead, or use another email. */
  emailTaken: 'EMAIL_TAKEN',
  /**
   * A browser session request came without the registered `Origin` of its app, or a public command
   * came from an origin other than the console (HTTP 403). Call through the app server.
   */
  originRejected: 'ORIGIN_REJECTED',
  /** The password reset link is unknown, used or expired (HTTP 410). Request a new one. */
  resetLinkInvalid: 'RESET_LINK_INVALID',
  /**
   * The invite link or invite id is unknown, accepted, revoked, expired or replaced by a resend
   * (HTTP 410). Ask the tenant admin for a new invite.
   */
  inviteInvalid: 'INVITE_INVALID',
  /** The accepting account's email differs from the invited email (HTTP 409). Use that email. */
  inviteEmailMismatch: 'INVITE_EMAIL_MISMATCH',
  /** The tenant already has an unexpired pending invite for that email (HTTP 409). Resend it. */
  invitePending: 'INVITE_PENDING',
  /** The invited email is already a member of the tenant (HTTP 409). No invite is needed. */
  memberExists: 'MEMBER_EXISTS',
  /** The target principal is neither a member nor an agent of this tenant (HTTP 404). */
  memberNotFound: 'MEMBER_NOT_FOUND',
  /** The change would leave the tenant without an owner (HTTP 409). Promote another owner first. */
  lastOwner: 'LAST_OWNER',
  /**
   * A grant pairs an access value with the wrong scope shape, names a missing scope, or exceeds the
   * granter's own access (HTTP 422); `issues` points at the entry. Correct the grant.
   */
  grantInvalid: 'GRANT_INVALID',
  /** A token was requested for a principal that is not an agent of this tenant (HTTP 422). */
  principalKindInvalid: 'PRINCIPAL_KIND_INVALID',
  /**
   * An editor entry ticket could not be redeemed for any reason (HTTP 404); the reasons are never
   * told apart. Launch the editor again from the console.
   */
  ticketInvalid: 'TICKET_INVALID',
  /** The email change link is unknown, used, superseded or expired (HTTP 410). Request again. */
  emailChangeLinkInvalid: 'EMAIL_CHANGE_LINK_INVALID',
  /**
   * Avatar bytes have the wrong type, exceed 1 MiB, do not match their hash, or the profile names
   * an avatar the user never uploaded (HTTP 422). Upload a PNG, JPEG or WebP image.
   */
  avatarInvalid: 'AVATAR_INVALID',
  /**
   * A user tried to leave or delete a personal tenant, which can be neither (HTTP 409); this
   * includes a personal tenant promoted to a team. Leave or rename it instead.
   */
  tenantPersonal: 'TENANT_PERSONAL',
  /**
   * `org.deleteTenant` found projects that are not deleted (HTTP 409); the body's `projects` counts
   * them. Delete or move the projects first.
   */
  tenantNotEmpty: 'TENANT_NOT_EMPTY',
  /**
   * `org.deleteWorkspace` found projects that are not deleted (HTTP 409); the body's `projects`
   * counts them. Delete or copy the projects elsewhere first.
   */
  workspaceNotEmpty: 'WORKSPACE_NOT_EMPTY',
  /**
   * The command needs to send mail but the service has no mailer (not `--dev` and no real adapter)
   * (HTTP 503). Configure a mailer or run in development mode.
   */
  mailerUnavailable: 'MAILER_UNAVAILABLE',
  /** `bootstrap` ran on a service that already has a user (exit status 1). Sign up instead. */
  bootstrapRejected: 'BOOTSTRAP_REJECTED',
  /**
   * `org.setMemberRole` sets a role the caller may not give, or changes an owner's role without
   * being owner (HTTP 422). Ask an owner.
   */
  roleInvalid: 'ROLE_INVALID',
  /** A workspace with that id already exists in the tenant (HTTP 409). Choose another id. */
  workspaceExists: 'WORKSPACE_EXISTS',
  /**
   * `org.createWorkspace` names the id of a deleted workspace that can still be restored (HTTP
   * 409). Restore that workspace, choose another id, or wait for its purge.
   */
  workspaceDeleted: 'WORKSPACE_DELETED',
  /**
   * A version reference does not resolve inside the command's project or visible material scope:
   * missing, pruned by retention, or owned by another project, workspace or tenant (HTTP 404). The
   * body never tells these apart. Pick a reference from the history.
   */
  versionNotFound: 'VERSION_NOT_FOUND',
  /**
   * A named checkpoint with that label already exists in the project (HTTP 409). Choose another
   * label.
   */
  versionLabelTaken: 'VERSION_LABEL_TAKEN',
  /**
   * A note rule the schema cannot express failed: the command needs `note.title`, or an annotation
   * has neither text nor tags (HTTP 422); `issues` carries the field path. Fill the field.
   */
  versionNoteInvalid: 'VERSION_NOTE_INVALID',
  /** A material with that id already exists (HTTP 409); the body carries the existing material. */
  materialExists: 'MATERIAL_EXISTS',
  /** The material or revision does not exist or is not visible to the caller (HTTP 404). */
  materialNotFound: 'MATERIAL_NOT_FOUND',
  /**
   * A material id lacks the `t-`, `w-` or `p-` prefix of the command's scope, or the id grammar
   * (HTTP 422). Use the scope prefix.
   */
  materialIdInvalid: 'MATERIAL_ID_INVALID',
  /**
   * A project outside a material's defining scope tried to lock one of its `draft` revisions (HTTP
   * 422). Lock an active revision.
   */
  materialRevisionHidden: 'MATERIAL_REVISION_HIDDEN',
  /**
   * An assembled publish found no uploaded descriptor manifest for the project (HTTP 409). Run
   * `partom publish` once to upload `descriptors.json`.
   */
  manifestMissing: 'MANIFEST_MISSING',
  /** Publish validation failed (HTTP 422); `issues` says why. Nothing moved. */
  publishRejected: 'PUBLISH_REJECTED',
  /**
   * `org.setRuleSeverity` named a locked or unknown rule (HTTP 422); `issues` names the rule. Only
   * accessibility and style rules are adjustable.
   */
  ruleLocked: 'RULE_LOCKED',
  /**
   * The OpenAPI import of `material.create` failed: `partom import` did not run, a requested
   * `operationId` is missing, the generated table or models failed the contract checks, or the
   * document has a non-local `$ref` (HTTP 422); `issues` carries the reports. Nothing was written.
   */
  resourceImportRejected: 'RESOURCE_IMPORT_REJECTED',
  /**
   * An uploaded asset is not an allowed image, font or video type, or its bytes do not match the
   * declared `Content-Type` (HTTP 415). SVG is never accepted.
   */
  assetTypeUnsupported: 'ASSET_TYPE_UNSUPPORTED',
  /** An uploaded asset exceeds its size limit (HTTP 413); `limit` carries the byte limit. */
  assetTooLarge: 'ASSET_TOO_LARGE',
  /**
   * A project with that id already exists in the workspace, including one pending purge (HTTP 409);
   * the body carries its summary only when the caller can see it. Choose another id.
   */
  projectExists: 'PROJECT_EXISTS',
  /**
   * The asset has no undeleted record in the project, or a published asset read names an unknown
   * hash (HTTP 404).
   */
  assetNotFound: 'ASSET_NOT_FOUND',
  /**
   * Principal id generation collided on every retry attempt and could not allocate a fresh id (HTTP
   * 500). Retry the request.
   */
  principalIdExhausted: 'PRINCIPAL_ID_EXHAUSTED',
  /**
   * `PUT /tree` supplied a `base` revision older than the project's current revision (HTTP 409);
   * `conflicts` names the affected paths. Pull and merge first.
   */
  projectRevisionConflict: 'PROJECT_REVISION_CONFLICT',
  /**
   * A hosted MCP write tool left the project with a check error it did not have before (HTTP 422);
   * `errors` lists the new ones. Nothing is committed: change the edit so the project still passes
   * `project_check`.
   */
  projectCheckFailed: 'PROJECT_CHECK_FAILED',
  /**
   * A project-scoped CLI operation ran outside any directory containing `part.project.json` (HTTP
   * 400). Run from inside a project directory.
   */
  projectDirRequired: 'PROJECT_DIR_REQUIRED',
  /**
   * An isolated project build failed or timed out (HTTP 422); the build record holds the failure
   * logs and environment pointers remain unchanged.
   */
  buildFailed: 'BUILD_FAILED',
  /** `rollback` targeted an environment with no previous succeeded build to revert to (HTTP 409). */
  envNoPreviousBuild: 'ENV_NO_PREVIOUS_BUILD',
  /**
   * Project copy failed mid-operation and rolled back atomically so no partial project remains
   * (HTTP 500).
   */
  copyFailed: 'COPY_FAILED',
  /**
   * A policy material above the project forbids it (HTTP 403): a plugin it leaves out, a required
   * release check that does not hold, or a missing approval. `blockers` lists each reason with the
   * name of its policy; change the project, meet the check, get the approval, or change the
   * policy.
   */
  policyRefused: 'POLICY_REFUSED',
  /** A one-time CLI link authorization code does not exist or has expired (HTTP 410). */
  linkCodeExpired: 'LINK_CODE_EXPIRED',
  /** A one-time CLI link authorization code was already redeemed (HTTP 409). */
  linkCodeConsumed: 'LINK_CODE_CONSUMED'
} as const

/** Value union of every `part.catalog` error code. */
export type IPartCatalogErrorCode = (typeof PartCatalogErrorCode)[keyof typeof PartCatalogErrorCode]
