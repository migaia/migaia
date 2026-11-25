/**
 * Command definition shape, its value tables and the `defineCommand` builder that adds the common
 * input fields by construction.
 */
import { JsonStandardSchema } from '../json-standard-schema.ts'
import { PLATFORM_ID_PATTERN } from '../platform-id.ts'
import { isRecord } from '../record.ts'
import type { IJsonSchema } from '../types.ts'
import type { ICommandInput, ICommandName, ICommandOutput } from './types.ts'

/** Whether a command only reads or also writes. */
export const CommandKind = { read: 'read', write: 'write' } as const
/** One command kind. */
export type CommandKind = keyof typeof CommandKind

/** Level of a command; it decides the HTTP exit (`commandRoute`). */
export const CommandLevel = {
  service: 'service',
  tenant: 'tenant',
  workspace: 'workspace',
  project: 'project'
} as const
/** One command level. */
export type CommandLevel = keyof typeof CommandLevel

/** `key`: the write input carries `idempotencyKey`; `none`: no key and no idempotency record. */
export const CommandIdempotency = { key: 'key', none: 'none' } as const
/** One idempotency mode. */
export type CommandIdempotency = keyof typeof CommandIdempotency

/** Kinds of principals: users, organisations and agents. */
export const PrincipalKind = { user: 'user', org: 'org', agent: 'agent' } as const
/** One principal kind. */
export type PrincipalKind = keyof typeof PrincipalKind

/** Tenant roles; `owner` includes `admin`, which includes `member`. */
export const TenantRole = { owner: 'owner', admin: 'admin', member: 'member' } as const
/** One tenant role. */
export type TenantRole = keyof typeof TenantRole

/** Grant access values; `admin` exists only on workspaces. */
export const GrantAccess = {
  read: 'read',
  write: 'write',
  admin: 'admin',
  publish: 'publish'
} as const
/** One grant access value. */
export type GrantAccess = keyof typeof GrantAccess

/** Layer a grant lands on, derived from whether `IGrantScopeRef.project` is present. */
export const GrantScope = { workspace: 'workspace', project: 'project' } as const
/** One grant scope. */
export type GrantScope = keyof typeof GrantScope

/** Applications that issue sessions. */
export const SessionApp = { console: 'console', editor: 'editor' } as const
/** One session application. */
export type SessionApp = keyof typeof SessionApp

/** Stored invite states; expiry is derived from `expiresAt`, never stored. */
export const InviteStatus = {
  pending: 'pending',
  accepted: 'accepted',
  revoked: 'revoked'
} as const
/** One invite status. */
export type InviteStatus = keyof typeof InviteStatus

/** Invite link states shown to a link holder; `unknown` covers missing and malformed tokens. */
export const InviteLinkStatus = {
  pending: 'pending',
  expired: 'expired',
  revoked: 'revoked',
  used: 'used',
  unknown: 'unknown'
} as const
/** One invite link status. */
export type InviteLinkStatus = keyof typeof InviteLinkStatus

/** Kinds of outbox mails in development mode. */
export const MailKind = {
  invite: 'invite',
  reset: 'reset',
  emailChange: 'emailChange',
  emailChangeNotice: 'emailChangeNotice'
} as const
/** One mail kind. */
export type MailKind = keyof typeof MailKind

/** Kinds of command requirements; identity evaluates them. */
export const RequirementKind = {
  public: 'public',
  user: 'user',
  tenant: 'tenant',
  workspace: 'workspace',
  project: 'project',
  material: 'material',
  release: 'release',
  projectDelete: 'projectDelete',
  appClient: 'appClient',
  versionTarget: 'versionTarget',
  authenticated: 'authenticated'
} as const
/** One requirement kind. */
export type RequirementKind = keyof typeof RequirementKind

/** Permission requirement of a command; the single declaration identity checks against. */
export type ICommandRequirement =
  | { readonly kind: 'public' }
  | { readonly kind: 'authenticated' }
  | { readonly kind: 'user'; readonly app?: SessionApp }
  | { readonly kind: 'tenant'; readonly role: TenantRole; readonly app?: SessionApp }
  | { readonly kind: 'workspace'; readonly access: GrantAccess }
  | { readonly kind: 'project'; readonly access: GrantAccess; readonly app?: SessionApp }
  | { readonly kind: 'material'; readonly access: GrantAccess }
  | { readonly kind: 'release' }
  | { readonly kind: 'projectDelete' }
  | { readonly kind: 'appClient'; readonly app: SessionApp }
  | { readonly kind: 'versionTarget' }

/**
 * One command: its input and output schemas, requirement, agent access, idempotency, exits and (on
 * write commands only, always present) the read commands it invalidates.
 */
export type ICommandDefinition<TIn = unknown, TOut = unknown> = {
  readonly name: ICommandName
  readonly kind: CommandKind
  readonly level: CommandLevel
  readonly title: string
  readonly description: string
  readonly input: JsonStandardSchema<TIn>
  readonly output: JsonStandardSchema<TOut>
  readonly requires: ICommandRequirement
  readonly agent: boolean
  readonly fieldRequires?: Readonly<Record<string, ICommandRequirement>>
  readonly idempotency: CommandIdempotency
  readonly devOnly?: true
  readonly cliOnly?: true
  readonly everyLevel?: true
  readonly invalidates?: readonly ICommandName[]
}

/**
 * Data of one command before the builder adds common fields. `input` is an object schema or `{
 * oneOf }` of object schemas without the common fields; `output` is the item schema when `paged`.
 * `versioned` adds `expectedVersion`; write commands list `invalidates`.
 */
export type ICommandSpec<N extends ICommandName> = {
  readonly name: N
  readonly kind: CommandKind
  readonly level: CommandLevel
  readonly title: string
  readonly description: string
  readonly input: IJsonSchema
  readonly output: IJsonSchema
  readonly requires: ICommandRequirement
  readonly agent: boolean
  readonly idempotency?: CommandIdempotency
  readonly fieldRequires?: Readonly<Record<string, ICommandRequirement>>
  readonly devOnly?: true
  readonly cliOnly?: true
  readonly everyLevel?: true
  readonly invalidates?: readonly ICommandName[]
  readonly versioned?: true
  readonly paged?: true
}

/** Idempotency key: 8–128 characters of `[A-Za-z0-9_-]`. */
const IDEMPOTENCY_KEY = { type: 'string', pattern: '^[A-Za-z0-9_-]{8,128}$' } as const
/** Project id field filled by the route context. */
const PROJECT_FIELD = { type: 'string', pattern: PLATFORM_ID_PATTERN } as const
/** Optimistic version of the draft, material or record. */
const EXPECTED_VERSION = { type: 'integer', minimum: 0 } as const
/** Page size: 1–200, default 50. */
const PAGE_LIMIT = { type: 'integer', minimum: 1, maximum: 200 } as const
/** Opaque page cursor of at most 512 characters. */
const PAGE_CURSOR = { type: 'string', maxLength: 512 } as const

/** Common fields a command spec implies, as property schemas and required names. */
function commonFields<N extends ICommandName>(
  spec: ICommandSpec<N>
): {
  readonly properties: Record<string, IJsonSchema>
  readonly required: string[]
} {
  /** Properties and required names collected. */
  const properties: Record<string, IJsonSchema> = {}
  const required: string[] = []
  if (spec.kind === 'write' && (spec.idempotency ?? 'key') === 'key') {
    properties.idempotencyKey = IDEMPOTENCY_KEY
    required.push('idempotencyKey')
  }
  if (spec.level === 'project') {
    properties.project = PROJECT_FIELD
    required.push('project')
  }
  if (spec.versioned === true) {
    properties.expectedVersion = EXPECTED_VERSION
    required.push('expectedVersion')
  }
  if (spec.paged === true) {
    properties.limit = PAGE_LIMIT
    properties.cursor = PAGE_CURSOR
  }
  return { properties, required }
}

/** One closed object branch with the common fields added. */
function withCommon(branch: IJsonSchema, common: ReturnType<typeof commonFields>): IJsonSchema {
  return Object.freeze({
    ...branch,
    type: 'object',
    properties: { ...(isRecord(branch.properties) ? branch.properties : {}), ...common.properties },
    required: [...(Array.isArray(branch.required) ? branch.required : []), ...common.required],
    additionalProperties: false
  })
}

/** Input schema of a spec: one closed object, or a closed object per `oneOf` branch. */
function inputSchema<N extends ICommandName>(spec: ICommandSpec<N>): IJsonSchema {
  /** Common fields of the spec. */
  const common = commonFields(spec)
  if (!Array.isArray(spec.input.oneOf)) return withCommon(spec.input, common)
  return Object.freeze({
    type: 'object',
    oneOf: spec.input.oneOf.map((branch) => withCommon(branch as IJsonSchema, common))
  })
}

/** Output schema of a spec: the page wrapper `{ items, next? }` when paged. */
function outputSchema<N extends ICommandName>(spec: ICommandSpec<N>): IJsonSchema {
  if (spec.paged !== true) return spec.output
  return Object.freeze({
    type: 'object',
    properties: {
      items: { type: 'array', maxItems: 200, items: spec.output },
      next: PAGE_CURSOR
    },
    required: ['items'],
    additionalProperties: false
  })
}

/**
 * Builds one frozen command definition: closed input with the common fields (idempotency key,
 * project, expected version, page input), paged output wrapper, default idempotency `key`, and
 * `invalidates` kept only on write commands.
 */
export function defineCommand<N extends ICommandName>(
  spec: ICommandSpec<N>
): ICommandDefinition<ICommandInput<N>, ICommandOutput<N>> {
  return Object.freeze({
    name: spec.name,
    kind: spec.kind,
    level: spec.level,
    title: spec.title,
    description: spec.description,
    input: new JsonStandardSchema<ICommandInput<N>>(inputSchema(spec)),
    output: new JsonStandardSchema<ICommandOutput<N>>(outputSchema(spec)),
    requires: spec.requires,
    agent: spec.agent,
    idempotency: spec.idempotency ?? 'key',
    ...(spec.fieldRequires === undefined ? {} : { fieldRequires: spec.fieldRequires }),
    ...(spec.devOnly === undefined ? {} : { devOnly: spec.devOnly }),
    ...(spec.cliOnly === undefined ? {} : { cliOnly: spec.cliOnly }),
    ...(spec.everyLevel === undefined ? {} : { everyLevel: spec.everyLevel }),
    ...(spec.kind === 'write' ? { invalidates: Object.freeze([...(spec.invalidates ?? [])]) } : {})
  })
}
