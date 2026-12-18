import { TsHeader } from '@migaia/part-contract'
/** Environments of every project; fixed list of three. */
export const ENVIRONMENTS = ['dev', 'staging', 'prod'] as const

/** One environment name. */
export type IEnvironment = (typeof ENVIRONMENTS)[number]

/**
 * Prefix of the limiter key that counts a credential's tree pushes, so they do not share the
 * general write budget of the same credential. Used only by the tree push route.
 */
export const TREE_PUSH_BUDGET_PREFIX = 'tree-push:'

/** Encodes one variable key segment so a value containing `/` never reaches another prefix. */
function seg(value: string): string {
  return encodeURIComponent(value)
}

/** Twelve-digit zero-padded sequence number; keeps per-prefix counters in key order. */
export function seqText(seq: number): string {
  return String(seq).padStart(12, '0')
}

/**
 * Fixed-width text with every digit replaced by its nine's complement, so ascending key order lists
 * the newest ISO time (or the highest padded sequence) first.
 */
function newestFirst(text: string): string {
  return text.replace(/\d/g, (digit) => String(9 - Number(digit)))
}

/**
 * Key tail of one audit record: its time, scope segment and per-scope sequence, ordered so a
 * forward scan lists the newest record first (the console shows recent activity from the top).
 */
function auditTail(at: string, scope: string, seq: number): string {
  return `${newestFirst(at)}/${scope}/${newestFirst(seqText(seq))}`
}

/** Tenant prefix `t/<tenant>`; also the tenant scope queue key. */
function tenantKey(tenant: string): string {
  return `t/${seg(tenant)}`
}

/** Workspace prefix `t/<tenant>/w/<workspace>`; also the workspace scope queue key. */
function workspaceKey(tenant: string, workspace: string): string {
  return `${tenantKey(tenant)}/w/${seg(workspace)}`
}

/** Project prefix `t/<tenant>/w/<workspace>/p/<project>`; also the project scope queue key. */
function projectKey(tenant: string, workspace: string, project: string): string {
  return `${workspaceKey(tenant, workspace)}/p/${seg(project)}`
}

/**
 * Identity keys under the single global prefix `id/`; only identity code builds them (and the
 * command engine for service-level idempotency records and account queue keys).
 */
const IdentityKey = {
  principal: (kind: string, id: string): string => `id/principal/${kind}/${seg(id)}`,
  principalPrefix: (kind: string): string => `id/principal/${kind}/`,
  email: (emailKey: string): string => `id/email/${emailKey}`,
  /** Account queue key of one user. */
  user: (user: string): string => `id/user/${seg(user)}`,
  membership: (principal: string, tenant: string): string =>
    `id/membership/${seg(principal)}/${seg(tenant)}`,
  membershipPrefix: (principal: string): string => `id/membership/${seg(principal)}/`,
  loginFail: (emailKey: string): string => `id/login-fail/${emailKey}`,
  session: (hash: string): string => `id/session/${hash}`,
  sessionByUser: (user: string, hash: string): string => `id/session-by-user/${seg(user)}/${hash}`,
  sessionByUserPrefix: (user: string): string => `id/session-by-user/${seg(user)}/`,
  sessionChild: (parent: string, hash: string): string => `id/session-child/${parent}/${hash}`,
  sessionChildPrefix: (parent: string): string => `id/session-child/${parent}/`,
  sessionProject: (tenant: string, workspace: string, project: string, hash: string): string =>
    `id/session-project/${seg(tenant)}/${seg(workspace)}/${seg(project)}/${hash}`,
  sessionProjectPrefix: (tenant: string, workspace: string, project: string): string =>
    `id/session-project/${seg(tenant)}/${seg(workspace)}/${seg(project)}/`,
  sessionTenant: (tenant: string, user: string, hash: string): string =>
    `id/session-tenant/${seg(tenant)}/${seg(user)}/${hash}`,
  sessionTenantPrefix: (tenant: string, user: string): string =>
    `id/session-tenant/${seg(tenant)}/${seg(user)}/`,
  agentToken: (hash: string): string => `id/agent-token/${hash}`,
  expire: (at: string, key: string): string => `id/expire/${at}/${key}`,
  expirePrefix: (): string => 'id/expire/',
  idem: (principal: string, key: string): string => `id/idem/${seg(principal)}/${seg(key)}`,
  idemExp: (principal: string, at: string, key: string): string =>
    `id/idem-exp/${seg(principal)}/${at}/${seg(key)}`,
  idemExpPrefix: (principal: string): string => `id/idem-exp/${seg(principal)}/`,
  reset: (hash: string): string => `id/reset/${hash}`,
  resetByUser: (user: string): string => `id/reset-by-user/${seg(user)}`,
  inviteToken: (hash: string): string => `id/invite-token/${hash}`,
  ticket: (hash: string): string => `id/ticket/${hash}`,
  appClient: (hash: string): string => `id/app-client/${hash}`,
  outbox: (at: string, seq: number): string => `id/outbox/${at}/${seqText(seq)}`,
  outboxPrefix: (): string => 'id/outbox/',
  outboxSeq: (): string => 'id/outbox-seq',
  pat: (hash: string): string => `id/pat/${hash}`,
  patByUser: (user: string, tenant: string, id: string): string =>
    `id/pat-by-user/${seg(user)}/${seg(tenant)}/${seg(id)}`,
  patByUserPrefix: (user: string, tenant?: string): string =>
    tenant === undefined
      ? `id/pat-by-user/${seg(user)}/`
      : `id/pat-by-user/${seg(user)}/${seg(tenant)}/`,
  avatar: (user: string, hash: string): string => `id/avatar/${seg(user)}/${hash}`,
  /** Type record of one avatar upload; lists a user's avatars by prefix. */
  avatarMeta: (user: string, hash: string): string => `id/avatar-meta/${seg(user)}/${hash}`,
  avatarMetaPrefix: (user: string): string => `id/avatar-meta/${seg(user)}/`,
  emailChange: (hash: string): string => `id/email-change/${hash}`,
  emailChangeByUser: (user: string): string => `id/email-change-by-user/${seg(user)}`,
  accountAudit: (user: string, at: string, seq: number): string =>
    `id/account-audit/${seg(user)}/${newestFirst(at)}/${newestFirst(seqText(seq))}`,
  accountAuditPrefix: (user: string): string => `id/account-audit/${seg(user)}/`,
  accountAuditSeq: (user: string): string => `id/account-audit-seq/${seg(user)}`,
  /** One-time CLI link authorization code record (`id/link-code/<sha256>`). */
  linkCode: (hash: string): string => `id/link-code/${hash}`,
  /** Dev-mode read-only Demo tenant registry (`{ tenantId, workspaces }`). */
  demoTenant: 'id/demo-tenant'
} as const

/** Tenant-scoped keys; every builder starts with `t/<tenant>/`. */
const TenantKey = {
  /** Scope queue key and key prefix of a tenant. */
  scope: tenantKey,
  member: (tenant: string, principal: string): string =>
    `${tenantKey(tenant)}/member/${seg(principal)}`,
  memberPrefix: (tenant: string): string => `${tenantKey(tenant)}/member/`,
  owner: (tenant: string, principal: string): string =>
    `${tenantKey(tenant)}/owner/${seg(principal)}`,
  ownerPrefix: (tenant: string): string => `${tenantKey(tenant)}/owner/`,
  invite: (tenant: string, id: string): string => `${tenantKey(tenant)}/invite/${seg(id)}`,
  invitePrefix: (tenant: string): string => `${tenantKey(tenant)}/invite/`,
  inviteEmail: (tenant: string, emailKey: string): string =>
    `${tenantKey(tenant)}/invite-email/${emailKey}`,
  workspace: (tenant: string, workspace: string): string =>
    `${tenantKey(tenant)}/ws/${seg(workspace)}`,
  workspacePrefix: (tenant: string): string => `${tenantKey(tenant)}/ws/`,
  /**
   * Record of a deleted workspace until its purge. While the record is here instead of at
   * `workspace`, every reader finds no workspace, and its id stays taken.
   */
  deletedWorkspace: (tenant: string, workspace: string): string =>
    `${tenantKey(tenant)}/ws-deleted/${seg(workspace)}`,
  deletedWorkspacePrefix: (tenant: string): string => `${tenantKey(tenant)}/ws-deleted/`,
  grantWorkspace: (tenant: string, kind: string, principal: string, workspace: string): string =>
    `${tenantKey(tenant)}/grant/${kind}/${seg(principal)}/ws/${seg(workspace)}`,
  grantProject: (
    tenant: string,
    kind: string,
    principal: string,
    workspace: string,
    project: string
  ): string =>
    `${tenantKey(tenant)}/grant/${kind}/${seg(principal)}/p/${seg(workspace)}/${seg(project)}`,
  grantPrefix: (tenant: string, kind: string, principal: string): string =>
    `${tenantKey(tenant)}/grant/${kind}/${seg(principal)}/`,
  grantScopeWorkspace: (
    tenant: string,
    workspace: string,
    kind: string,
    principal: string
  ): string => `${tenantKey(tenant)}/grant-scope/ws/${seg(workspace)}/${kind}/${seg(principal)}`,
  grantScopeWorkspacePrefix: (tenant: string, workspace: string): string =>
    `${tenantKey(tenant)}/grant-scope/ws/${seg(workspace)}/`,
  grantScopeProject: (
    tenant: string,
    workspace: string,
    project: string,
    kind: string,
    principal: string
  ): string =>
    `${tenantKey(tenant)}/grant-scope/p/${seg(workspace)}/${seg(project)}/${kind}/${seg(principal)}`,
  /** Reverse grant keys of every project of a workspace. */
  grantScopeProjectsPrefix: (tenant: string, workspace: string): string =>
    `${tenantKey(tenant)}/grant-scope/p/${seg(workspace)}/`,
  grantScopeProjectPrefix: (tenant: string, workspace: string, project: string): string =>
    `${tenantKey(tenant)}/grant-scope/p/${seg(workspace)}/${seg(project)}/`,
  agentTokenBy: (tenant: string, agent: string, id: string): string =>
    `${tenantKey(tenant)}/agent-token-by/${seg(agent)}/${seg(id)}`,
  agentTokenByPrefix: (tenant: string, agent: string): string =>
    `${tenantKey(tenant)}/agent-token-by/${seg(agent)}/`,
  /** Agent token index of every agent of a tenant. */
  agentTokenByAllPrefix: (tenant: string): string => `${tenantKey(tenant)}/agent-token-by/`,
  /** Grants of every principal of one kind in a tenant. */
  grantKindPrefix: (tenant: string, kind: string): string => `${tenantKey(tenant)}/grant/${kind}/`,
  /** Personal token index of every user of a tenant. */
  patIdPrefix: (tenant: string): string => `${tenantKey(tenant)}/pat-id/`,
  patId: (tenant: string, id: string): string => `${tenantKey(tenant)}/pat-id/${seg(id)}`,
  idem: (tenant: string, principal: string, key: string, workspace?: string): string =>
    workspace === undefined
      ? `${tenantKey(tenant)}/idem/${seg(principal)}/${seg(key)}`
      : `${tenantKey(tenant)}/idem/${seg(principal)}/w/${seg(workspace)}/${seg(key)}`,
  idemExp: (
    tenant: string,
    principal: string,
    at: string,
    key: string,
    workspace?: string
  ): string =>
    workspace === undefined
      ? `${tenantKey(tenant)}/idem-exp/${seg(principal)}/${at}/${seg(key)}`
      : `${tenantKey(tenant)}/idem-exp/${seg(principal)}/${at}/w/${seg(workspace)}/${seg(key)}`,
  idemExpPrefix: (tenant: string, principal: string): string =>
    `${tenantKey(tenant)}/idem-exp/${seg(principal)}/`,
  audit: (tenant: string, at: string, scope: string, seq: number): string =>
    `${tenantKey(tenant)}/audit/${auditTail(at, scope, seq)}`,
  auditPrefix: (tenant: string): string => `${tenantKey(tenant)}/audit/`,
  auditBy: (tenant: string, principal: string, at: string, scope: string, seq: number): string =>
    `${tenantKey(tenant)}/audit-by/${seg(principal)}/${auditTail(at, scope, seq)}`,
  auditKind: (tenant: string, kind: string, at: string, scope: string, seq: number): string =>
    `${tenantKey(tenant)}/audit-kind/${kind}/${auditTail(at, scope, seq)}`,
  auditProject: (
    tenant: string,
    workspace: string,
    project: string,
    at: string,
    scope: string,
    seq: number
  ): string =>
    `${tenantKey(tenant)}/audit-proj/${seg(workspace)}/${seg(project)}/${auditTail(at, scope, seq)}`,
  /** Audit sequence counter of one scope prefix (tenant, workspace or project). */
  auditSeq: (scopePrefix: string): string => `${scopePrefix}/audit-seq`
} as const

/** Inverted twelve-digit sequence: ascending key order lists the highest sequence first. */
export function invText(seq: number): string {
  return seqText(999999999999 - seq)
}

/**
 * Keys of one project, built from its prefix `P = t/<T>/w/<W>/p/<P>`. Byte values and record values
 * never share a key (the backend shares one key space). Timeline and history keys use inverted
 * sequences so an ascending scan lists the newest first.
 */
const ProjectKey = {
  record: (p: string): string => `${p}/project`,
  state: (p: string): string => `${p}/catalog-state`,
  draft: (p: string): string => `${p}/draft`,
  draftLog: (p: string, version: number): string => `${p}/draft-log/${seqText(version)}`,
  content: (p: string, hash: string): string => `${p}/content/${hash}`,
  contentRef: (p: string, hash: string): string => `${p}/content-ref/${hash}`,
  checkpoint: (p: string, id: string): string => `${p}/ckpt/${id}`,
  checkpointRef: (p: string, id: string): string => `${p}/ckpt-ref/${id}`,
  saveQueue: (p: string, seq: number): string => `${p}/save-queue/${seqText(seq)}`,
  saveQueuePrefix: (p: string): string => `${p}/save-queue/`,
  label: (p: string, name: string): string => `${p}/label/${seg(name)}`,
  env: (p: string, env: string, seq: number): string => `${p}/env/${env}/${invText(seq)}`,
  envPrefix: (p: string, env: string): string => `${p}/env/${env}/`,
  asset: (p: string, hash: string): string => `${p}/asset/${hash}`,
  /** Index entry of one byte value stored below a scope prefix (purges find bytes through it). */
  byteIndex: (p: string, key: string): string => `${p}/bytes-index/${seg(key)}`,
  byteIndexPrefix: (p: string): string => `${p}/bytes-index/`,
  assetPrefix: (p: string): string => `${p}/asset/`
} as const

/**
 * Version history keys below any history owner prefix (a project or a material): the event counter,
 * events by inverted sequence, the reference index, filter indexes and annotations.
 */
const HistoryKey = {
  seq: (owner: string): string => `${owner}/seq`,
  event: (owner: string, seq: number): string => `${owner}/v/${invText(seq)}`,
  eventPrefix: (owner: string): string => `${owner}/v/`,
  ref: (owner: string, ref: string): string => `${owner}/vref/${seg(ref)}`,
  index: (owner: string, dimension: string, value: string, seq: number): string =>
    `${owner}/${dimension}/${seg(value)}/${invText(seq)}`,
  indexPrefix: (owner: string, dimension: string, value: string): string =>
    `${owner}/${dimension}/${seg(value)}/`,
  note: (owner: string, ref: string, seq: number): string =>
    `${owner}/note/${seg(ref)}/${seqText(seq)}`,
  notePrefix: (owner: string, ref: string): string => `${owner}/note/${seg(ref)}/`
} as const

/** Material keys below the prefix of the scope that owns the material. */
const MaterialKey = {
  record: (scope: string, id: string): string => `${scope}/mat/${seg(id)}`,
  recordPrefix: (scope: string): string => `${scope}/mat/`,
  /** History owner prefix of one material (revisions, working copy, events). */
  owner: (scope: string, id: string): string => `${scope}/matx/${seg(id)}`,
  revision: (owner: string, hash: string): string => `${owner}/rev/${hash}`,
  revisionSeq: (owner: string, seq: number): string => `${owner}/rev-seq/${seqText(seq)}`,
  working: (owner: string): string => `${owner}/working`
} as const

/** Tenant-wide asset and usage keys, and workspace conflict index keys. */
const OrgKey = {
  assetBlob: (tenant: string, hash: string): string => `${tenantKey(tenant)}/asset-blob/${hash}`,
  /** Counter of undeleted project records of one tenant asset (bytes stay while it is above 0). */
  assetHolders: (tenant: string, hash: string): string =>
    `${tenantKey(tenant)}/asset-holders/${hash}`,
  /** Holder counters of every asset of a tenant. */
  assetHoldersPrefix: (tenant: string): string => `${tenantKey(tenant)}/asset-holders/`,
  usage: (tenant: string, id: string, rest: string): string =>
    `${tenantKey(tenant)}/usage/${seg(id)}/${rest}`,
  usagePrefix: (tenant: string, id: string): string => `${tenantKey(tenant)}/usage/${seg(id)}/`,
  conflict: (tenant: string, workspace: string, project: string): string =>
    `${workspaceKey(tenant, workspace)}/conflicts/${seg(project)}`,
  conflictPrefix: (tenant: string, workspace: string): string =>
    `${workspaceKey(tenant, workspace)}/conflicts/`
} as const

/** History keys (shared by project and material timelines). */
export const HistoryStoreKey = HistoryKey

/**
 * Paths of project tree files the catalog reads itself. They are file names of the project format
 * shared with `partom` and part-host, so they never change; copy and library resolution read them.
 */
export const ProjectFile = {
  /** Library lock: each used library with its version and, for a workspace library, `../<id>`. */
  libsLock: 'part.libs.lock.json',
  /** Project identity (org, workspace, project, title), rewritten when a project is copied. */
  projectJson: 'part.project.json'
} as const

/**
 * Input digest a platform package's build writes into its `dist/` (the repository dist stamp). A
 * rebuild with changed sources changes it, so build sandboxes key their cached copy of the package
 * on it.
 */
export const DIST_INPUT_DIGEST_FILE = '.input-digest.json'

/** Storage key builders; one place owns the key layout of the catalog database. */
export const StoreKey = {
  /** Identity keys under `id/`. */
  identity: IdentityKey,
  /** Tenant data keys under `t/<tenant>/`. */
  tenant: TenantKey,
  /** Workspace scope queue key and key prefix. */
  workspaceScope: workspaceKey,
  /** Project scope queue key and key prefix. */
  projectScope: projectKey,
  /**
   * Project index entry `W/projects/<project>` → `{ createdBy, state }`, written by project
   * commands.
   */
  projectIndex: (tenant: string, workspace: string, project: string): string =>
    `${workspaceKey(tenant, workspace)}/projects/${seg(project)}`,
  /** Prefix of a workspace's project index. */
  projectIndexPrefix: (tenant: string, workspace: string): string =>
    `${workspaceKey(tenant, workspace)}/projects/`,
  /** Project purge queue entry; with the workspace one, the only non-tenant keys outside `id/`. */
  purgeQueue: (at: string, tenant: string, workspace: string, project: string): string =>
    `purge/${at}/${seg(tenant)}/${seg(workspace)}/${seg(project)}`,
  /** Workspace purge queue entry. */
  workspacePurgeQueue: (at: string, tenant: string, workspace: string): string =>
    `purge-ws/${at}/${seg(tenant)}/${seg(workspace)}`,
  /** Project data keys below a project prefix `P` (from `projectScope`). */
  p: ProjectKey,
  /** Material keys below a material scope prefix (tenant, workspace or project prefix). */
  mat: MaterialKey,
  /** Tenant asset, usage and conflict keys. */
  org: OrgKey
} as const

/** Issue rule ids the catalog reports inside changeset results. */
export const CatalogRule = {
  patchOp: 'changeset.patch-op',
  moduleName: 'changeset.module-name'
} as const

/** Fixed messages of the catalog service. */
export const CatalogText = {
  usage:
    'usage: part-service serve --data <dir> --app-origin console=<origin> [--app-origin editor=<origin>] [--dev]\n' +
    '         [--invite-ttl 7d] [--reset-ttl 30m] [--port 0] [--public-base <url>] [--project-dir [<t>/<w>/<p>=]<dir>]... [--allow-origin <origin>]...\n' +
    '       part-service app-client create --data <dir> --app console|editor\n' +
    '       part-service bootstrap --data <dir> --email <e> --name <display name> [--tenant-name <name>]',
  authRequired: 'a valid credential is required',
  authForbidden: 'the credential does not allow this request',
  rateLimited: 'too many requests; retry later',
  contentHashMismatch: 'uploaded content does not match its declared hash',
  artifactNotFound: 'build artifact not found',
  envUnpublished: (env: string): string => `environment ${env} has no published build`,
  requestInvalid: 'invalid request',
  projectRevisionConflict: 'project tree revision conflict; pull and merge before pushing',
  projectCheckFailed: 'the edit adds a project check error; nothing was committed',
  projectDirRequired: 'part.project.json not found in current or parent directories',
  buildFailed: 'isolated project build failed',
  envNoPreviousBuild: 'environment has no previous build to roll back to',
  copyFailed: 'project copy failed and rolled back cleanly',
  policyRefused: 'a policy above the project forbids this',
  linkCodeExpired: 'the link authorization code is invalid or expired',
  linkCodeConsumed: 'the link authorization code has already been used'
} as const

/** Fixed messages of the command engine and exits; never carry request values. */
export const CommandText = {
  scopeNotFound: 'the scope does not exist or is not visible',
  commandUnknown: 'no such command on this exit',
  commandInputInvalid: 'the command input does not match its schema',
  commandAgentForbidden: 'agents may not call this command',
  provenanceForbidden: 'authorKind is set by the server and may not be sent',
  idempotencyKeyRequired: 'this command requires an idempotencyKey',
  idempotencyKeyReused: 'the idempotencyKey was used for a different request',
  versionConflict: 'the stored version differs from expectedVersion',
  commandDeadline: 'the command did not finish before its deadline',
  projectArchived: 'the project is archived or deleted',
  handlerDuplicate: (name: string): string => `duplicate or unknown command handler: ${name}`,
  handlerMissing: (name: string): string => `command without a handler: ${name}`,
  /** Service log line of a failure audit that could not be written. */
  auditFailed: 'failure audit could not be written',
  /** Service log line of a post-commit task that failed. */
  afterCommitFailed: 'post-commit task failed',
  /** Service log line of a cross-tenant refusal with no home tenant to audit into. */
  refusalUnaudited: 'refusal without a home tenant; not audited'
} as const

/** Fixed messages of identity: accounts, sessions, invites, permissions and mail. */
export const IdentityText = {
  credentialsInvalid: 'the email or password is not correct',
  loginLocked: 'too many failed sign-ins; try again later',
  emailTaken: 'an account with this email already exists',
  originRejected: 'the request origin is not allowed for this credential',
  resetLinkInvalid: 'the reset link is not valid',
  inviteInvalid: 'the invite is not valid',
  inviteEmailMismatch: 'the invite was sent to another email',
  invitePending: 'a pending invite for this email exists',
  memberExists: 'the email already belongs to a member',
  memberNotFound: 'the principal is not a member of this tenant',
  lastOwner: 'the tenant must keep an owner',
  grantInvalid: 'the grant is not allowed',
  principalKindInvalid: 'tokens can only be issued to agents of this tenant',
  ticketInvalid: 'the entry ticket is not valid',
  emailChangeLinkInvalid: 'the email change link is not valid',
  avatarInvalid: 'the avatar is not a valid image upload',
  tenantPersonal: 'a personal tenant cannot be left or deleted',
  tenantNotEmpty: 'the tenant still has projects; delete them first',
  tenantConfirmMismatch: 'confirm must equal the tenant name',
  mailerUnavailable: 'mail is not configured on this service',
  bootstrapRejected: 'the service already has users',
  roleInvalid: 'the role cannot be set by this caller',
  workspaceExists: 'a workspace with this id already exists',
  workspaceDeleted: 'a deleted workspace still holds this id; restore it or choose another id',
  workspaceIdInvalid: 'the workspace id is not valid',
  workspaceNotEmpty: 'the workspace still has projects; delete them first',
  workspaceConfirmMismatch: 'confirm must equal the workspace id',
  principalIdExhausted: 'could not allocate a fresh principal id',
  emailInvalid: 'the email address is not valid',
  /** Derived name of a personal tenant before it is promoted. */
  personalTenantName: (displayName: string): string => `${displayName} 的空间`,
  /** Startup log line when no mailer is configured. */
  mailerMissing: '未配置发信，邀请与重置不可用',
  /** Service log line of a mail delivery failure. */
  mailFailed: 'mail delivery failed',
  /** Service log line of an expiry sweep entry that could not be deleted. */
  sweepFailed: 'expiry sweep entry failed',
  /** Service log lines of account events; they carry the email key, never the email. */
  loginOk: 'login succeeded',
  loginFailed: 'login failed',
  loginLockedLog: 'login locked',
  logout: 'logout',
  resetRequested: 'password reset requested',
  linkUnresolved: 'one-time link without a user',
  /** Mail subjects and bodies; only one-time links, never secrets of other kinds. */
  inviteSubject: (tenant: string): string => `邀请你加入 ${tenant}`,
  inviteBody: (inviter: string, tenant: string, link: string): string =>
    `${inviter} 邀请你加入 ${tenant}。打开链接接受邀请：\n${link}`,
  resetSubject: '重置密码',
  resetBody: (link: string): string => `打开链接设置新密码：\n${link}`,
  emailChangeSubject: '确认新邮箱',
  emailChangeBody: (link: string): string => `打开链接确认把账号邮箱改为本地址：\n${link}`,
  emailChangeNoticeSubject: '邮箱变更请求',
  emailChangeNoticeBody: (newEmail: string): string =>
    `有人请求把你的账号邮箱改为 ${newEmail}。如果不是你本人，请修改密码。`,
  /** Link paths of the console hash routes. */
  inviteLink: (origin: string, token: string): string => `${origin}/invite/${token}`,
  resetLink: (origin: string, token: string): string => `${origin}/reset/${token}`,
  emailChangeLink: (origin: string, token: string): string => `${origin}/email/${token}`,
  launchLink: (origin: string, ticket: string): string => `${origin}/launch#ticket=${ticket}`,
  /** CLI messages. */
  ttlInvalid: 'invalid --invite-ttl or --reset-ttl',
  appOriginInvalid: 'invalid --app-origin',
  passwordMissing: 'bootstrap reads the password from standard input'
} as const

/**
 * Header names and values between the service and the app servers; the names come from the contract
 * package, which the app servers read too. The session id travels only in these response headers,
 * never in JSON, and CORS never exposes them.
 */
export const IdentityHeader = {
  authorization: TsHeader.authorization,
  sessionSet: TsHeader.sessionSet,
  sessionMaxAge: TsHeader.sessionMaxAge,
  sessionClear: TsHeader.sessionClear,
  sessionClearValue: '1',
  appClient: TsHeader.appClient,
  clientAddress: TsHeader.clientAddress,
  clientAgent: TsHeader.clientAgent,
  retryAfter: 'retry-after',
  /** `TS-Authorization` schemes. */
  schemeSession: 'Session ',
  schemeBearer: 'Bearer ',
  schemeAppClient: 'AppClient ',
  /** Prefix that marks a personal access token. */
  patPrefix: 'pat_'
} as const

/** Fixed messages of projects, versions, materials, releases and assets; never carry values. */
export const OrgText = {
  versionNotFound: 'the version reference does not resolve',
  versionLabelTaken: 'the label is already used in this project',
  versionNoteInvalid: "the version note does not meet this command's rules",
  materialExists: 'a material with this id already exists',
  materialNotFound: 'the material or revision does not exist or is not visible',
  materialIdInvalid: 'the material id does not carry the scope prefix',
  materialRevisionHidden: 'draft revisions are only visible inside their scope',
  manifestMissing: 'the project has no uploaded descriptor manifest',
  publishRejected: 'the project build is not deliverable',
  ruleLocked: 'the rule is locked or unknown',
  resourceImportRejected: 'the OpenAPI import or its module build failed',
  assetTypeUnsupported: 'the asset type is not accepted',
  assetTooLarge: 'the asset exceeds its size limit',
  projectExists: 'a project with this id already exists',
  /**
   * Issue of `org.createProject` when `preset` names neither a built-in starter nor a preset of the
   * tenant or the platform; the console shows it under the preset picker.
   */
  presetUnknown: 'no built-in or saved preset has this id',
  /**
   * Issue of a preset save when a default plugin is not a plugin id; the id is written into the
   * generated `part.config.ts` of every project started from the preset.
   */
  presetPluginInvalid: 'default plugins must be plugin ids',
  /** Issue of a policy save allowing a plugin the platform does not offer. */
  policyPluginUnknown: (id: string): string => `"${id}" is not a plugin a project can enable`,
  /** Issue of a policy save requiring a check the platform does not run. */
  policyCheckUnknown: (id: string): string => `"${id}" is not a check the platform runs`,
  /** Issue of an approval request for an environment policies do not guard. */
  approvalEnvironment: 'this environment takes releases without an approval',
  /** Issue of a preset save naming a plugin the preset form does not offer. */
  presetPluginUnknown: (id: string): string => `"${id}" is not a plugin a preset can enable`,
  /** Issue of a preset save enabling two plugins of a group that takes one. */
  presetPluginsSameJob: (first: string, second: string): string =>
    `"${first}" and "${second}" do the same job; enable one of them`,
  /** Issue of saving a `preset` as a material; only `preset.create` presets reach a project. */
  presetNotMaterial: 'presets are saved with preset.create, not as a material',
  assetNotFound: 'the asset does not exist',
  /** Input issue message when `governance.ship` names a channel that is not a delivery environment. */
  shipChannelInvalid: 'channel must be one of dev, staging or prod',
  /**
   * Input issue message when `governance.inspectSource` carries an `edit` that is not a non-empty
   * string path plus a string value; the Material Center's structured tables send that shape.
   */
  inspectEditInvalid: 'edit must be { path: string[], value: string }',
  /**
   * Input issue message when `project.applyScaffold` names a package manager new projects cannot
   * pin.
   */
  packageManagerInvalid: 'packageManager must be one of pnpm, npm, bun or aube',
  /** Input issue message when `project.applyScaffold` carries aliases that leave the project. */
  pathAliasesInvalid: 'pathAliases must map patterns to ./ targets inside the project',
  /** Input issue message when `project.applyScaffold` names a formatter other than oxfmt or bun. */
  formatterInvalid: 'formatter must be oxfmt or bun',
  /**
   * Input issue message when `project.applyScaffold` names a type checker other than tsc, bun or
   * oxlint.
   */
  typeCheckerInvalid: 'typeChecker must be tsc, bun or oxlint',
  /**
   * Input issue message when oxlint is asked to type-check a project that does not lint with
   * oxlint; the type check runs inside oxlint, so one tool serves both jobs or neither.
   */
  oxlintCheckNeedsLint: 'typeChecker oxlint needs lint',
  /**
   * Input issue message when a monorepo workspace names npm, which has no workspace protocol for
   * packages that depend on each other; bun, pnpm and aube are offered.
   */
  monorepoManagerInvalid: 'a monorepo uses bun, pnpm or aube',
  /** Input issue message when bun fmt or bun check is asked for a project that does not use bun. */
  bunToolsNeedBun: 'bun fmt and bun check need packageManager bun',
  /**
   * Input issue message when `project.applyScaffold` carries registries that are not http(s)
   * addresses, repeat a scope, or name a token that is not an environment variable name.
   */
  registriesInvalid:
    'registries must be http(s) addresses, one per scope, with tokens given as environment variable names',
  /**
   * Input issue message when `project.applyScaffold` carries git settings without a section.name
   * key.
   */
  gitConfigInvalid:
    'gitConfig keys must be section.name or section.subsection.name, values one line',
  /**
   * Input issue message when a monorepo workspace names an npm scope npm would refuse; every
   * package name of the workspace starts with it.
   */
  monorepoScopeInvalid: 'monorepo scope must be a lowercase npm scope such as acme',
  /**
   * Input issue message when the scaffold of a monorepo package sets something the workspace root
   * owns (package scope, package manager, tools, aliases, registries, git settings, repository).
   */
  monorepoOwned: 'this setting belongs to the monorepo workspace and cannot be set per package',
  /** Note issue message of a missing required title. */
  titleRequired: 'this command requires a title',
  /** Annotation issue message when text and tags are both empty. */
  annotationEmpty: 'an annotation needs text or tags',
  /** Input issue messages of checks the schema cannot express. */
  confirmMismatch: 'confirm must equal the project id',
  sameAsset: 'from and to must differ',
  urlInvalid: 'url must use https or http on localhost / 127.0.0.1',
  /** Input issue message when an asset name violates upload naming rules. */
  assetNameInvalid:
    'asset name must be non-blank, at most 200 characters, and contain no control characters or path separators',
  projectDirMissing: 'no --project-dir',
  /**
   * Import issue messages of `resource-import.ts`: an unreadable document, a requested
   * `operationId` the document lacks, and two imported materials with one id.
   */
  importParse: 'the OpenAPI document could not be parsed',
  importOperation: 'the document has no operation with this operationId',
  importDuplicate: 'two imported materials would have the same id',
  /** Hint attached to results whose locked revision is deprecated. */
  deprecatedHint: 'a locked material revision is deprecated',
  /** Service log lines of post-commit and periodic tasks. */
  usageFailed: 'usage index maintenance failed',
  pruneFailed: 'retention cleanup failed',
  purgeFailed: 'project purge failed',
  blobCheckFailed: 'asset byte cleanup failed',
  /** Path of a project's byte routes relative to the catalog root, with a trailing `/`. */
  projectPath: (tenant: string, workspace: string, project: string): string =>
    `t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/`,
  /** Address of a published asset. */
  publicAsset: (base: string, tenant: string, hash: string): string =>
    `${base}/public/t/${encodeURIComponent(tenant)}/a/${hash}`,
  /** Preview address with the draft parameter. */
  previewUrl: (base: string, tenant: string, workspace: string, project: string): string =>
    `${base}${base.includes('?') ? '&' : '?'}draft=${encodeURIComponent(`${tenant}/${workspace}/${project}`)}`
} as const

/** Response header and content type values of the byte routes. */
export const ByteHeader = {
  assetName: TsHeader.assetName,
  immutable: 'public, max-age=31536000, immutable',
  privateImmutable: 'private, max-age=31536000, immutable',
  privateNoStore: 'private, no-store',
  nosniff: 'nosniff',
  javascript: 'text/javascript',
  text: 'text/plain; charset=utf-8',
  json: 'application/json'
} as const
