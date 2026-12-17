/**
 * JSON Schema fragments shared by command inputs and outputs. Each fragment is declared once here;
 * command files only compose them. Objects are closed unless noted.
 */
import { MaterialCategory } from '../editor-hints.ts'
import { AuditAction, AuditCredential, AuditOutcome } from '../platform/audit.ts'
import { CONTENT_HASH_PATTERN } from '../platform/delivery.ts'
import { PLATFORM_ID_PATTERN } from '../platform-id.ts'
import { ASSET_REF_PATTERN } from '../platform/assets.ts'
import type { IJsonSchema } from '../types.ts'
import {
  ANNOTATION_JSON_SCHEMA,
  CheckpointOrigin,
  EnvironmentName,
  HistoryEntryKind,
  LABEL_PATTERN,
  RevisionLifecycle,
  VERSION_NOTE_JSON_SCHEMA,
  VERSION_REF_PATTERN,
  VersionChangeType
} from './version.ts'
import {
  GrantAccess,
  InviteStatus,
  MailKind,
  PrincipalKind,
  SessionApp,
  TenantRole
} from './schema.ts'

/** Default upper bounds of input strings and arrays without a stated limit. */
export const InputLimit = { text: 1000, items: 1000, bulk: 10000, source: 2_000_000 } as const

/** A string of at most `max` (and at least `min`) code points. */
export function str(max: number = InputLimit.text, min?: number): IJsonSchema {
  return min === undefined
    ? { type: 'string', maxLength: max }
    : { type: 'string', minLength: min, maxLength: max }
}

/** A string matching a pattern. */
export function pat(pattern: string): IJsonSchema {
  return { type: 'string', pattern }
}

/** An integer in `[min, max]`. */
export function int(min?: number, max?: number): IJsonSchema {
  return {
    type: 'integer',
    ...(min === undefined ? {} : { minimum: min }),
    ...(max === undefined ? {} : { maximum: max })
  }
}

/** One of the values of an enum-like constant object. */
export function oneOfValues(table: Readonly<Record<string, string>>): IJsonSchema {
  return { type: 'string', enum: Object.values(table) }
}

/** One of the given string values. */
export function values(list: readonly string[]): IJsonSchema {
  return { type: 'string', enum: list }
}

/** A closed object with the given properties and required names. */
export function obj(
  properties: Readonly<Record<string, IJsonSchema>>,
  required: readonly string[] = []
): IJsonSchema {
  return { type: 'object', properties, required, additionalProperties: false }
}

/** An array of items with at most `max` (and at least `min`) entries. */
export function arr(items: IJsonSchema, max: number = InputLimit.items, min?: number): IJsonSchema {
  return { type: 'array', items, maxItems: max, ...(min === undefined ? {} : { minItems: min }) }
}

/** The schema or `null`. */
export function nullable(schema: IJsonSchema): IJsonSchema {
  return { anyOf: [schema, { type: 'null' }] }
}

/** Marks a field as secret (`x-secret: true`) for redaction by audit, logs and idempotency records. */
export function secret(schema: IJsonSchema): IJsonSchema {
  return { ...schema, 'x-secret': true }
}

/** Adds a description to a schema. */
export function described(schema: IJsonSchema, description: string): IJsonSchema {
  return { ...schema, description }
}

/** Any boolean. */
export const BOOL: IJsonSchema = { type: 'boolean' }
/** Any number. */
export const NUM: IJsonSchema = { type: 'number' }
/** Any string (outputs). */
export const TEXT: IJsonSchema = { type: 'string' }
/** Any JSON value. */
export const ANY: IJsonSchema = {}
/** An open JSON object (descriptor or page content). */
export const OPEN: IJsonSchema = { type: 'object' }
/** Empty closed input object. */
export const EMPTY: IJsonSchema = obj({})
/** `{ ok: true }` output. */
export const OK: IJsonSchema = obj({ ok: { const: true } }, ['ok'])
/** `{ removed: boolean }` output. */
export const REMOVED: IJsonSchema = obj({ removed: BOOL }, ['removed'])
/** Relative seconds. */
export const SECONDS: IJsonSchema = int(0)

/** Platform id (tenant, workspace, project). */
export const ID: IJsonSchema = pat(PLATFORM_ID_PATTERN)
/** Content hash. */
export const HASH: IJsonSchema = pat(CONTENT_HASH_PATTERN)
/** Descriptor id `name@major`. */
export const DESCRIPTOR_ID: IJsonSchema = {
  type: 'string',
  maxLength: 300,
  pattern: '^[A-Za-z0-9_.:/-]+@\\d+$'
}
/** Version reference of any of the six forms. */
export const VERSION_REF: IJsonSchema = pat(VERSION_REF_PATTERN)
/** Checkpoint label. */
export const LABEL: IJsonSchema = pat(LABEL_PATTERN)
/** Version note input. */
export const NOTE: IJsonSchema = VERSION_NOTE_JSON_SCHEMA
/** Annotation input. */
export const ANNOTATION: IJsonSchema = ANNOTATION_JSON_SCHEMA
/** Environment name. */
export const ENV: IJsonSchema = oneOfValues(EnvironmentName)
/** Email address. */
export const EMAIL: IJsonSchema = { type: 'string', maxLength: 254, pattern: '^[^\\s@]+@[^\\s@]+$' }
/**
 * Fewest characters a password may have; sign-up, reset and password-change forms check it before
 * sending so they never accept a password the service refuses.
 */
export const PASSWORD_MIN_LENGTH = 10
/**
 * Material kinds whose source is one JSON object instead of a `defineXXX(...)` module. The service
 * parses their saved source as JSON, and the console drafts and edits them as JSON.
 */
export const JSON_MATERIAL_KINDS: readonly string[] = [
  'page',
  'fragment',
  'preset',
  'asset',
  'plugin',
  'policy'
]
/** Password (secret). */
export const PASSWORD: IJsonSchema = secret({
  type: 'string',
  minLength: PASSWORD_MIN_LENGTH,
  maxLength: 256
})
/** One-time token of 43 base64url characters (secret). */
export const ONE_TIME: IJsonSchema = secret(pat('^[A-Za-z0-9_-]{43}$'))
/** Display or tenant name. */
export const NAME80: IJsonSchema = str(80, 1)
/** Asset reference value. */
export const ASSET_REF: IJsonSchema = pat(ASSET_REF_PATTERN)
/** Grant access value. */
export const ACCESS: IJsonSchema = oneOfValues(GrantAccess)
/** Read or write access. */
export const READ_WRITE: IJsonSchema = values(['read', 'write'])
/** Tenant role. */
export const ROLE: IJsonSchema = oneOfValues(TenantRole)
/** Expiry in days. */
export const EXPIRES_DAYS: IJsonSchema = int(1, 365)

/** `IGrantScopeRef`. */
export const GRANT_SCOPE: IJsonSchema = obj({ workspace: ID, project: ID }, ['workspace'])
/** `IScopeRef` of a material. */
export const SCOPE_REF: IJsonSchema = obj(
  { level: values(['tenant', 'workspace', 'project']), id: ID },
  ['level', 'id']
)
/** Material scope of a summary: a scope ref or the platform. */
export const MATERIAL_SCOPE: IJsonSchema = {
  anyOf: [SCOPE_REF, obj({ level: { const: 'platform' } }, ['level'])]
}
/** `IGrant`. */
export const GRANT: IJsonSchema = obj({ principal: TEXT, scope: GRANT_SCOPE, access: ACCESS }, [
  'principal',
  'scope',
  'access'
])
/** `IMembership`. */
export const MEMBERSHIP: IJsonSchema = obj({ principal: TEXT, tenant: TEXT, role: ROLE }, [
  'principal',
  'tenant',
  'role'
])
/** `IUser`. */
export const USER: IJsonSchema = obj(
  { id: TEXT, email: TEXT, displayName: TEXT, avatar: TEXT, defaultTenant: TEXT, version: int(0) },
  ['id', 'email', 'displayName', 'version']
)
/** `ITenantSummary`. */
export const TENANT_SUMMARY: IJsonSchema = obj(
  { id: TEXT, name: TEXT, role: ROLE, personal: BOOL, can: obj({ admin: BOOL }, ['admin']) },
  ['id', 'name', 'role', 'personal', 'can']
)
/** `IAuthResult`; session ids travel only in response headers. */
export const AUTH_RESULT: IJsonSchema = obj({ user: USER, tenant: TENANT_SUMMARY }, ['user'])
/** `IInviteInput`. */
export const INVITE_INPUT: IJsonSchema = obj(
  {
    email: EMAIL,
    role: values(['admin', 'member']),
    grants: arr(obj({ scope: GRANT_SCOPE, access: READ_WRITE }, ['scope', 'access']), 50)
  },
  ['email', 'role']
)
/** `IInviteSummary`. */
export const INVITE_SUMMARY: IJsonSchema = obj(
  {
    id: TEXT,
    email: TEXT,
    role: TEXT,
    status: oneOfValues(InviteStatus),
    expired: BOOL,
    invitedBy: TEXT,
    expiresInSeconds: SECONDS
  },
  ['id', 'email', 'role', 'status', 'expired', 'invitedBy', 'expiresInSeconds']
)
/** `IInviteInfo`: only `pending` carries details. */
export const INVITE_INFO: IJsonSchema = {
  type: 'object',
  oneOf: [
    obj(
      {
        status: { const: 'pending' },
        tenantName: TEXT,
        email: TEXT,
        role: TEXT,
        inviterName: TEXT,
        expiresInSeconds: SECONDS
      },
      ['status', 'tenantName', 'email', 'role', 'inviterName', 'expiresInSeconds']
    ),
    obj({ status: values(['expired', 'revoked', 'used', 'unknown']) }, ['status'])
  ]
}
/** `IPersonalTokenSummary`; never carries the token. */
export const PERSONAL_TOKEN_SUMMARY: IJsonSchema = obj(
  {
    id: TEXT,
    label: TEXT,
    scope: GRANT_SCOPE,
    access: READ_WRITE,
    createdAt: TEXT,
    expiresInSeconds: SECONDS,
    lastUsedSecondsAgo: SECONDS
  },
  ['id', 'label', 'access', 'createdAt', 'expiresInSeconds']
)
/** `IEditorBinding`. */
export const EDITOR_BINDING: IJsonSchema = obj(
  { tenant: TEXT, workspace: TEXT, project: TEXT, access: READ_WRITE },
  ['tenant', 'workspace', 'project', 'access']
)
/** `IMemberEntry`. */
export const MEMBER_ENTRY: IJsonSchema = obj(
  {
    principal: TEXT,
    kind: values(['user', 'agent']),
    displayName: TEXT,
    email: TEXT,
    role: ROLE,
    access: { type: 'array', items: ACCESS }
  },
  ['principal', 'kind', 'displayName']
)
/**
 * Monorepo settings of a workspace, given once when it is created: the npm scope its packages carry
 * and the root toolchain. The service checks the values (package manager, tools, registry
 * addresses, git keys, alias targets); the schema fixes only the shape.
 */
export const MONOREPO_INPUT: IJsonSchema = obj(
  {
    scope: str(214, 1),
    packageManager: str(20, 1),
    lint: BOOL,
    format: BOOL,
    formatter: str(20, 1),
    typeChecker: str(20, 1),
    pathAliases: arr(obj({ pattern: str(200, 1), target: str(200, 1) }, ['pattern', 'target']), 20),
    registries: arr(obj({ scope: str(214), url: str(2000, 1), tokenEnv: str(200) }, ['url']), 20),
    gitConfig: arr(obj({ key: str(200, 1), value: str(2000) }, ['key', 'value']), 50),
    repository: str(2000)
  },
  ['scope', 'packageManager']
)

/** `IWorkspaceSummary`. */
export const WORKSPACE_SUMMARY: IJsonSchema = obj(
  {
    id: TEXT,
    title: TEXT,
    description: TEXT,
    monorepo: obj({ scope: TEXT, packageManager: TEXT }, ['scope', 'packageManager']),
    can: obj({ read: BOOL, write: BOOL, admin: BOOL }, ['read', 'write', 'admin'])
  },
  ['id', 'title', 'can']
)
/** `IEditorSession`. */
export const EDITOR_SESSION: IJsonSchema = obj(
  {
    user: obj({ id: TEXT, displayName: TEXT }, ['id', 'displayName']),
    tenant: TEXT,
    workspace: TEXT,
    project: TEXT,
    access: READ_WRITE
  },
  ['user', 'tenant', 'workspace', 'project', 'access']
)
/** `IOutboxMail`. */
export const OUTBOX_MAIL: IJsonSchema = obj(
  { id: TEXT, kind: oneOfValues(MailKind), to: TEXT, subject: TEXT, text: TEXT, createdAt: TEXT },
  ['id', 'kind', 'to', 'subject', 'text', 'createdAt']
)
/** `ISessionSummary`; no credential values. */
export const SESSION_SUMMARY: IJsonSchema = obj(
  {
    publicId: TEXT,
    app: oneOfValues(SessionApp),
    device: TEXT,
    source: TEXT,
    lastUsedSecondsAgo: SECONDS,
    current: BOOL,
    project: TEXT,
    parent: TEXT
  },
  ['publicId', 'app', 'device', 'lastUsedSecondsAgo', 'current']
)
/** Rule severity values of `IRuleSetting`. */
const SEVERITY = values(['error', 'warning'])
/** `IRuleSetting`. */
export const RULE_SETTING: IJsonSchema = obj(
  {
    id: TEXT,
    category: TEXT,
    defaultSeverity: SEVERITY,
    adjustable: BOOL,
    severity: values(['error', 'warning', 'off'])
  },
  ['id', 'category', 'defaultSeverity', 'adjustable']
)
/** `IPrincipal`. */
export const PRINCIPAL: IJsonSchema = obj(
  { id: TEXT, title: TEXT, kind: oneOfValues(PrincipalKind) },
  ['id', 'title', 'kind']
)
/** Environment addresses accepted by project inputs; `publicRead` is set only by its own command. */
export const ENV_INPUT: IJsonSchema = obj({ clientUrl: str(2048), previewUrl: str(2048) })
/** Environments of project inputs. */
export const ENVIRONMENTS_INPUT: IJsonSchema = obj({
  dev: ENV_INPUT,
  staging: ENV_INPUT,
  prod: ENV_INPUT
})
/** One environment of a project summary. */
const ENV_SUMMARY = obj({ clientUrl: TEXT, previewUrl: TEXT, publicRead: BOOL }, ['publicRead'])
/** `IProjectSummary`. */
export const PROJECT_SUMMARY: IJsonSchema = obj(
  {
    id: TEXT,
    title: TEXT,
    environments: obj({ dev: ENV_SUMMARY, staging: ENV_SUMMARY, prod: ENV_SUMMARY }, [
      'dev',
      'staging',
      'prod'
    ]),
    settings: obj({ saveRetention: int(1) }, ['saveRetention']),
    createdBy: TEXT,
    archived: BOOL,
    deleted: BOOL,
    purgeInSeconds: SECONDS,
    preset: obj({ id: TEXT, version: int(1) }, ['id', 'version']),
    version: int(0),
    can: obj({ write: BOOL, publish: BOOL, admin: BOOL, archive: BOOL, delete: BOOL }, [
      'write',
      'publish',
      'admin',
      'archive',
      'delete'
    ])
  },
  ['id', 'title', 'environments', 'settings', 'createdBy', 'archived', 'deleted', 'version', 'can']
)
/** Server-written version note. */
export const VERSION_NOTE_OUT: IJsonSchema = {
  type: 'object',
  required: ['author', 'authorKind', 'createdAt']
}
/** Server-written annotation. */
export const ANNOTATION_OUT: IJsonSchema = {
  type: 'object',
  required: ['ref', 'author', 'authorKind', 'createdAt']
}
/** Reference location of a material or asset usage inside a project file. */
export const DEFINITION_REFERENCE: IJsonSchema = obj(
  {
    id: TEXT,
    kind: TEXT,
    file: TEXT,
    address: TEXT,
    path: TEXT
  },
  ['id', 'kind', 'file', 'path']
)
/** Module source of a material. */
export const MODULE_INPUT: IJsonSchema = obj(
  { name: str(512, 1), source: str(InputLimit.source) },
  ['name', 'source']
)
/** Descriptor content. */
export const DESCRIPTOR: IJsonSchema = {
  type: 'object',
  properties: { kind: TEXT, id: TEXT },
  required: ['kind', 'id']
}
/** `IMaterialSummary`. */
export const MATERIAL_SUMMARY: IJsonSchema = obj(
  {
    id: TEXT,
    kind: TEXT,
    category: oneOfValues(MaterialCategory),
    scope: MATERIAL_SCOPE,
    status: values(['active', 'deprecated']),
    replacedBy: TEXT,
    title: TEXT,
    icon: TEXT,
    active: TEXT,
    version: int(0),
    usageCount: int(0)
  },
  ['id', 'kind', 'scope', 'status', 'version', 'usageCount']
)
/** `IMaterialRevision`. */
export const MATERIAL_REVISION: IJsonSchema = obj(
  {
    materialId: TEXT,
    revision: TEXT,
    lifecycle: oneOfValues(RevisionLifecycle),
    origin: oneOfValues(CheckpointOrigin),
    descriptor: DESCRIPTOR,
    module: obj({ name: TEXT, source: TEXT }, ['name', 'source']),
    note: VERSION_NOTE_OUT,
    createdAt: TEXT
  },
  ['materialId', 'revision', 'lifecycle', 'origin', 'descriptor', 'note', 'createdAt']
)
/** `IMaterialUsage`. */
export const MATERIAL_USAGE: IJsonSchema = obj(
  { project: TEXT, reference: DEFINITION_REFERENCE, pinned: TEXT },
  ['project', 'reference']
)
/** `IMaterialGraph`. */
export const MATERIAL_GRAPH: IJsonSchema = obj(
  {
    nodes: {
      type: 'array',
      items: obj(
        {
          id: TEXT,
          kind: TEXT,
          category: oneOfValues(MaterialCategory),
          scope: MATERIAL_SCOPE,
          status: values(['active', 'deprecated']),
          usageCount: int(0)
        },
        ['id', 'kind', 'scope', 'status', 'usageCount']
      )
    },
    edges: {
      type: 'array',
      items: obj({ from: TEXT, to: TEXT, kind: TEXT }, ['from', 'to', 'kind'])
    },
    truncated: BOOL
  },
  ['nodes', 'edges', 'truncated']
)
/** `IHistoryFilter`. */
export const HISTORY_FILTER: IJsonSchema = obj({
  tags: arr(str(40, 1), 64),
  changeTypes: arr(oneOfValues(VersionChangeType), 7),
  authors: arr(str(), 100),
  authorKinds: arr(values(['human', 'agent', 'generator']), 3),
  kinds: arr(oneOfValues(HistoryEntryKind), 7),
  origins: arr(oneOfValues(CheckpointOrigin), 6),
  from: str(64),
  to: str(64)
})
/** Fields of `IHistoryEntry`. */
const HISTORY_FIELDS: Readonly<Record<string, IJsonSchema>> = {
  ref: TEXT,
  kind: oneOfValues(HistoryEntryKind),
  origin: oneOfValues(CheckpointOrigin),
  contentHash: TEXT,
  label: TEXT,
  env: ENV,
  from: TEXT,
  note: VERSION_NOTE_OUT,
  tags: { type: 'array', items: TEXT },
  annotations: { type: 'array', items: ANNOTATION_OUT },
  createdAt: TEXT
}
/** Required fields of `IHistoryEntry`. */
const HISTORY_REQUIRED = ['ref', 'kind', 'note', 'tags', 'annotations', 'createdAt']
/** `IHistoryEntry`. */
export const HISTORY_ENTRY: IJsonSchema = obj(HISTORY_FIELDS, HISTORY_REQUIRED)
/** `IReleaseEntry`. */
export const RELEASE_ENTRY: IJsonSchema = obj(
  {
    ...HISTORY_FIELDS,
    kind: values(['publish', 'promote', 'rollback']),
    buildId: TEXT,
    artifactHash: TEXT,
    rev: int(0),
    sequence: int(1)
  },
  [...HISTORY_REQUIRED, 'buildId', 'artifactHash', 'rev', 'sequence']
)
/** `IDraftState` representing a server-mode project working tree. */
export const DRAFT_STATE: IJsonSchema = obj(
  {
    version: int(0),
    baseRev: int(0),
    treeHash: TEXT,
    latestCheckpoint: TEXT,
    files: {
      type: 'array',
      items: obj({ path: TEXT, hash: TEXT, size: int(0) }, ['path', 'hash', 'size'])
    },
    environments: obj({ dev: TEXT, staging: TEXT, prod: TEXT }),
    conflicts: int(0)
  },
  ['version', 'baseRev', 'treeHash', 'files', 'environments', 'conflicts']
)
/** One JSON Patch operation. */
export const PATCH_OP: IJsonSchema = obj(
  { op: values(['add', 'remove', 'replace', 'move']), path: str(), from: str(), value: ANY },
  ['op', 'path']
)
/** `ITreeDiff`. */
export const DRAFT_DIFF: IJsonSchema = obj(
  {
    added: { type: 'array', items: TEXT },
    removed: { type: 'array', items: TEXT },
    modified: { type: 'array', items: TEXT },
    entries: {
      type: 'array',
      items: obj(
        {
          path: TEXT,
          status: values(['added', 'removed', 'modified']),
          beforeHash: TEXT,
          afterHash: TEXT
        },
        ['path', 'status']
      )
    },
    workCount: int(0)
  },
  ['added', 'removed', 'modified', 'entries', 'workCount']
)
/** `IConflictSummary`. */
export const CONFLICT_SUMMARY: IJsonSchema = obj(
  { project: TEXT, conflicts: int(0), since: TEXT },
  ['project', 'conflicts', 'since']
)
/** One file change submitted to `draft.save`. */
export const TREE_CHANGE_INPUT: IJsonSchema = obj(
  {
    path: str(512, 1),
    content: str(InputLimit.source),
    remove: BOOL
  },
  ['path']
)
/** Outcome of `draft.save`. */
export const TREE_CHANGE_RESULT: IJsonSchema = obj(
  {
    ok: BOOL,
    rev: int(0),
    treeHash: TEXT,
    changed: { type: 'array', items: TEXT },
    removed: { type: 'array', items: TEXT }
  },
  ['ok', 'rev', 'treeHash', 'changed', 'removed']
)
/** Issue list output. */
export const ISSUES: IJsonSchema = { type: 'array', items: OPEN }
/** `IAsset`. */
export const ASSET: IJsonSchema = obj(
  {
    id: TEXT,
    name: TEXT,
    type: TEXT,
    size: int(0),
    width: int(0),
    height: int(0),
    note: TEXT,
    createdBy: TEXT,
    createdAt: TEXT,
    version: int(0)
  },
  ['id', 'name', 'type', 'size', 'createdBy', 'createdAt', 'version']
)
/** `IAssetUsage`. */
export const ASSET_USAGE: IJsonSchema = obj(
  {
    project: TEXT,
    layer: values(['draft', ...Object.values(EnvironmentName)]),
    reference: DEFINITION_REFERENCE
  },
  ['project', 'layer', 'reference']
)
/** `IAuditRecord` (open for forward-compatible targets). */
export const AUDIT_RECORD: IJsonSchema = {
  type: 'object',
  properties: {
    action: oneOfValues(AuditAction),
    outcome: oneOfValues(AuditOutcome),
    credential: oneOfValues(AuditCredential),
    authorKind: values(['human', 'agent', 'generator'])
  },
  required: ['at', 'principal', 'actor', 'authorKind', 'action', 'targets', 'outcome']
}
/** `IOpenApiImport`; no URL field, the document is inline text. */
export const OPENAPI_IMPORT: IJsonSchema = obj(
  {
    document: str(InputLimit.source),
    format: values(['json', 'yaml']),
    operations: arr(str(200, 1), 64, 1),
    id: DESCRIPTOR_ID
  },
  ['document', 'format', 'operations', 'id']
)
/** One command catalog entry, as `commands.list` returns it. */
export const CATALOG_ENTRY: IJsonSchema = {
  type: 'object',
  properties: {
    name: TEXT,
    kind: values(['read', 'write']),
    level: TEXT,
    route: TEXT,
    input: OPEN,
    output: OPEN
  },
  required: [
    'name',
    'title',
    'description',
    'kind',
    'level',
    'requires',
    'agent',
    'idempotency',
    'route',
    'input',
    'output'
  ]
}
