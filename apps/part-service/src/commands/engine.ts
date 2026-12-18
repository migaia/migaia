import { isScopedMaterialId, type IAuditTarget, type IJsonSchema } from '@migaia/part-contract'
import {
  commandCatalog,
  Commands,
  parseVersionRef,
  validateAnnotation,
  VERSION_NOTE_POLICY,
  type ICommandCatalogEntry,
  type ICommandDefinition,
  type ICommandRequirement
} from '@migaia/part-contract/commands'
import type { AuditTrail, IAuditEntry } from '../audit.ts'
import {
  CatalogFailure,
  Code,
  failureBody,
  isCatalogFailure,
  type IAuditPrincipal,
  type IAuditScope
} from '../failure.ts'
import type { IPermissionResult, IProjectFacts, IResolvedPrincipal } from '../identity/types.ts'
import { ScopeQueue } from '../scope-queue.ts'
import type { CatalogStore, ICatalogKv } from '../store.ts'
import { CommandText, OrgText, StoreKey } from '../text.ts'
import { tokenHash, WriteLimiter } from '../tokens.ts'
import type {
  ICommandContext,
  ICommandHandler,
  ICommandHandlers,
  ICommandOutcome,
  ICommandScope,
  ISessionHeaders
} from './context.ts'
import { requireWorkspace } from '../identity/workspaces.ts'
import { LIMITS, Time } from '../service-rules.ts'

/** The permission gate identity provides; the engine calls `check` once per command. */
export type IPermissionGate = {
  /** The single permission check of a requirement on a scope. */
  check(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<IPermissionResult>
  /** Browser origin check of a session request (identity's CSRF rule). */
  origin(principal: IResolvedPrincipal, requirement: ICommandRequirement): IPermissionResult
  /**
   * True when the requirement can be met somewhere in `scope` (narrowed to `narrow` when given):
   * project requirements count when met on the workspace or on any project the caller can reach.
   * Used only for command listings; calls still go through `check`.
   */
  listable(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope,
    narrow?: { readonly workspace: string; readonly project?: string }
  ): Promise<boolean>
  /** Workspaces of `tenant` the caller can see, in key order (linear in grants or workspaces). */
  visibleWorkspaces(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string
  ): Promise<readonly string[]>
}

/** Engine construction options. */
export type ICommandEngineOptions = {
  readonly store: CatalogStore
  readonly audit: AuditTrail
  readonly gate: IPermissionGate
  /** Handler tables merged by name; a name in two tables is a startup failure. */
  readonly handlers: readonly ICommandHandlers[]
  /** Development mode: `dev.*` commands exist only here. */
  readonly dev: boolean
  /** Service clock in milliseconds. */
  readonly clock: () => number
  /** Service log; refusals and reported failures go here. */
  readonly log: (message: string, fields: Readonly<Record<string, unknown>>) => void
  /** Definitions to pair with; defaults to the contract command table. */
  readonly definitions?: Readonly<Record<string, ICommandDefinition>>
  /** Default deadline in milliseconds (30 seconds). */
  readonly deadlineMs?: number
  /** Project facts: project writes on archived or deleted projects are refused. */
  readonly facts?: IProjectFacts
  /** Project write commands exempt from the writable check. */
  readonly writableExempt?: ReadonlySet<string>
}

/** One call through an exit. */
export type ICommandCall = {
  readonly name: string
  readonly scope: ICommandScope
  readonly input: unknown
  readonly principal: IResolvedPrincipal
  readonly signal: AbortSignal
}

/** What the exit sends back. */
export type ICommandAnswer = {
  readonly status: number
  readonly body: unknown
  readonly session?: ISessionHeaders
  readonly headers?: Readonly<Record<string, string>>
}

/** Stored idempotency record; the body is the redacted output. */
type IIdempotencyRecord = {
  readonly name: string
  readonly inputHash: string
  readonly status: number
  readonly body: unknown
  readonly at: string
}

/** Time an idempotency record is kept. */
const IDEMPOTENCY_TTL_MS = LIMITS.command.repeatKept * Time.hour

/** Default command deadline. */
const DEFAULT_DEADLINE_MS = LIMITS.command.longest * Time.second

/**
 * Deadlines of commands that build or assemble: 60 seconds plus 30 for commands that run remote
 * module builds or imports, 60 seconds for assembled publishes. A fixed table of four names.
 */
const COMMAND_DEADLINE_MS: Readonly<Record<string, number>> = {
  'draft.save': 90000,
  'material.create': 90000,
  'material.revise': 90000,
  'release.publish': 60000
}

/** Placeholder written in place of `x-secret` fields. */
const REDACTED = '[redacted]'

/** True for a plain object. */
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** True when a definition is reachable on an exit level (project commands use the workspace exit). */
function onLevel(definition: ICommandDefinition, level: ICommandScope['level']): boolean {
  if (definition.everyLevel === true) return true
  if (definition.level === 'project') return level === 'workspace'
  return definition.level === level
}

/** True when a write input carries `authorKind` in a declared provenance position. */
function hasAuthorKind(input: Readonly<Record<string, unknown>>): boolean {
  return (
    'authorKind' in input ||
    (isRecord(input.provenance) && 'authorKind' in input.provenance) ||
    (isRecord(input.note) && 'authorKind' in input.note)
  )
}

/**
 * Copy of a value with every `x-secret` field of its schema replaced; walks the schema and value
 * together, so work is linear in the value.
 */
export function redactSecrets(schema: IJsonSchema | undefined, value: unknown): unknown {
  if (schema === undefined) return value
  if (schema['x-secret'] === true) return REDACTED
  if (Array.isArray(value))
    return value.map((item) => redactSecrets(schema.items as IJsonSchema | undefined, item))
  if (!isRecord(value)) return value
  /** Property schemas. */
  const properties = isRecord(schema.properties)
    ? (schema.properties as Record<string, IJsonSchema>)
    : {}
  /** Redacted copy. */
  const copy: Record<string, unknown> = {}
  for (const [key, item] of Object.entries(value)) copy[key] = redactSecrets(properties[key], item)
  return copy
}

/**
 * Hash of an input and route workspace without its idempotency key; distinct workspaces never
 * collide.
 */
function inputHashOf(scope: ICommandScope, input: Readonly<Record<string, unknown>>): string {
  /** Input without the key. */
  const { idempotencyKey: _key, ...rest } = input
  /** Canonical payload including workspace scope when present. */
  const payload = scope.workspace === undefined ? rest : { workspace: scope.workspace, input: rest }
  return tokenHash(JSON.stringify(payload))
}

/**
 * Extracts a material id from a command input (`id`, `descriptor.id`, `openapi.id`, or a
 * `revision:` version ref on `history.annotate`), or returns undefined when none is present.
 */
function inputMaterialId(input: Readonly<Record<string, unknown>>): string | undefined {
  if (typeof input.id === 'string') return input.id
  if (isRecord(input.descriptor) && typeof input.descriptor.id === 'string')
    return input.descriptor.id
  if (isRecord(input.openapi) && typeof input.openapi.id === 'string') return input.openapi.id
  if (typeof input.ref === 'string') {
    /** Parsed version ref on `history.annotate`. */
    const parsed = parseVersionRef(input.ref)
    if (parsed?.type === 'revision') return parsed.materialId
  }
  return undefined
}

/**
 * Project id targeted by a writable command, covering `project`-level commands, project-targeted
 * `history.annotate`, and project-scoped `material.*` commands.
 */
function writableProjectOf(
  definition: ICommandDefinition,
  input: Readonly<Record<string, unknown>>
): string | undefined {
  if (definition.level === 'project' || definition.name === 'history.annotate')
    if (typeof input.project === 'string') return input.project
  if (definition.name === 'history.annotate' || definition.name.startsWith('material.')) {
    /** Scope object when given explicitly (for `material.create`). */
    const explicit = isRecord(input.scope) ? input.scope : undefined
    if (explicit?.level === 'project' && typeof explicit.id === 'string') return explicit.id
    /** Material id carrying a `p-<project>.<name>@<ver>` scope prefix. */
    const materialId = inputMaterialId(input)
    if (materialId !== undefined && isScopedMaterialId(materialId) && materialId.startsWith('p-'))
      return materialId.slice(2, materialId.indexOf('.'))
  }
  return undefined
}

/** Schema issues as `{ path, message }` with dotted paths. */
function issuesOf(result: {
  readonly issues?: readonly { message: string; path?: readonly unknown[] }[]
}): { readonly path: string; readonly message: string }[] {
  return (result.issues ?? []).map((issue) => ({
    path: (issue.path ?? []).map(String).join('.'),
    message: issue.message
  }))
}

/** Default audit scope of a call: its route scope, with the input project on project commands. */
function routeAuditScope(
  definition: ICommandDefinition,
  scope: ICommandScope,
  input: Readonly<Record<string, unknown>>
): IAuditScope | undefined {
  if (scope.tenant === undefined) return undefined
  if (scope.workspace === undefined) return { tenant: scope.tenant }
  if (definition.level === 'project' && typeof input.project === 'string')
    return { tenant: scope.tenant, workspace: scope.workspace, project: input.project }
  return { tenant: scope.tenant, workspace: scope.workspace }
}

/** Queue key of an audit scope: the same key the scope's commands queue on. */
function queueKeyOf(scope: IAuditScope): string {
  if ('account' in scope) return StoreKey.identity.user(scope.account)
  if (scope.workspace !== undefined && scope.project !== undefined)
    return StoreKey.projectScope(scope.tenant, scope.workspace, scope.project)
  if (scope.workspace !== undefined) return StoreKey.workspaceScope(scope.tenant, scope.workspace)
  return StoreKey.tenant.scope(scope.tenant)
}

/**
 * The command engine: pairs contract definitions with handlers at startup, then runs every call in
 * one fixed order — command lookup, agent allow list, the single permission check (plus field
 * requirements), `authorKind`, idempotency key, input schema, rate limit, scope queue, one storage
 * transaction holding the handler's writes, the idempotency record and the audit record, then
 * post-commit tasks. Refusals write a failure audit through the same scope queue.
 */
export class CommandEngine {
  /** Construction options. */
  readonly #options: ICommandEngineOptions
  /** Definitions by name. */
  readonly #definitions: ReadonlyMap<string, ICommandDefinition>
  /** Handlers by name. */
  readonly #handlers: ReadonlyMap<string, ICommandHandler>
  /** Serial queues per scope key. */
  readonly #queue = new ScopeQueue()
  /** Write limiter per credential hash. */
  readonly #limiter = new WriteLimiter()
  /** Catalog entries by name (schemas with `x-secret`). */
  readonly #entries: ReadonlyMap<string, ICommandCatalogEntry>

  /** Pairs definitions with handlers; throws on duplicates, unknown or missing handlers. */
  constructor(options: ICommandEngineOptions) {
    this.#options = options
    /** Definitions to pair with. */
    const definitions = (options.definitions ?? Commands) as Readonly<
      Record<string, ICommandDefinition>
    >
    this.#definitions = new Map(Object.entries(definitions))
    this.#handlers = CommandEngine.#pair(this.#definitions, options.handlers, options.dev)
    this.#entries = new Map(
      commandCatalog({ dev: true }).map((entry) => [entry.name as string, entry])
    )
  }

  /** Merges handler tables and checks them against the definitions. */
  static #pair(
    definitions: ReadonlyMap<string, ICommandDefinition>,
    tables: readonly ICommandHandlers[],
    dev: boolean
  ): ReadonlyMap<string, ICommandHandler> {
    /** Merged handlers. */
    const handlers = new Map<string, ICommandHandler>()
    for (const table of tables)
      for (const [name, handler] of Object.entries(table)) {
        if (handlers.has(name) || !definitions.has(name))
          throw new CatalogFailure(Code.commandHandlerDuplicate, {
            cause: new Error(CommandText.handlerDuplicate(name))
          })
        handlers.set(name, handler)
      }
    for (const [name, definition] of definitions) {
      if (handlers.has(name)) continue
      if (definition.devOnly === true && !dev) continue
      throw new CatalogFailure(Code.commandHandlerMissing, {
        cause: new Error(CommandText.handlerMissing(name))
      })
    }
    return handlers
  }

  /** Number of scope keys with queued work (bounded by in-flight writes). */
  get queuedScopes(): number {
    return this.#queue.size
  }

  /** The queue every scope-keyed write of the service goes through (identity sweeps use it too). */
  get queue(): ScopeQueue {
    return this.#queue
  }

  /** The write limiter; the exit's periodic sweep keeps it bounded. */
  get limiter(): WriteLimiter {
    return this.#limiter
  }

  /** Definition callable on an exit, or undefined (unknown, CLI-only, development-only off `--dev`). */
  definitionOn(name: string, level: ICommandScope['level']): ICommandDefinition | undefined {
    /** Definition. */
    const definition = this.#definitions.get(name)
    if (definition === undefined || definition.cliOnly === true) return undefined
    if (!this.#handlers.has(name)) return undefined
    return onLevel(definition, level) ? definition : undefined
  }

  /** Catalog entry of a command. */
  entryOf(name: string): ICommandCatalogEntry | undefined {
    return this.#entries.get(name)
  }

  /** Every definition with a handler, in contract order. */
  definitions(): readonly ICommandDefinition[] {
    /** Definitions with handlers. */
    const list: ICommandDefinition[] = []
    for (const definition of this.#definitions.values())
      if (this.#handlers.has(definition.name) && definition.cliOnly !== true) list.push(definition)
    return list
  }

  /**
   * Runs a CLI-only or in-process call with an already resolved principal and no exit-level or
   * permission checks beyond the handler's own (used by `bootstrap`).
   */
  async runInProcess(
    name: string,
    input: Readonly<Record<string, unknown>>,
    principal: IResolvedPrincipal
  ): Promise<unknown> {
    /** Definition. */
    const definition = this.#definitions.get(name) as ICommandDefinition
    /** Handler. */
    const handler = this.#handlers.get(name) as ICommandHandler
    /** Validation result. */
    const valid = definition.input['~standard'].validate(input) as { issues?: [] }
    if (valid.issues !== undefined)
      throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues: issuesOf(valid) } })
    /** Scope of the call. */
    const scope: ICommandScope = { level: 'service', command: name }
    /** Keys. */
    const keys =
      handler.queue === undefined
        ? ['id/service']
        : await handler.queue(this.#options.store.kv, principal, scope, input)
    return this.#queue.run(keys, () =>
      this.#runInTransaction(definition, handler, principal, scope, input)
    )
  }

  /** Executes an in-process command handler and its audit write inside one transaction. */
  #runInTransaction(
    definition: ICommandDefinition,
    handler: ICommandHandler,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<unknown> {
    return this.#options.store.transaction(async (tx) => {
      /** Outcome. */
      const outcome = await handler.run(
        this.#context(tx, principal, scope, new AbortController().signal),
        input as never
      )
      await this.#writeAudit(
        tx,
        definition,
        principal,
        outcome.audit ?? undefined,
        outcome.targets ?? [],
        'ok'
      )
      return outcome.output
    })
  }

  /** Runs one call; refusals become answers, unexpected errors propagate. */
  async execute(call: ICommandCall): Promise<ICommandAnswer> {
    /** Definition, when callable on this exit. */
    const definition = this.definitionOn(call.name, call.scope.level)
    /** Input object (non-objects fail the schema). */
    const input = isRecord(call.input) ? call.input : {}
    /** Scope including the command name, so identity can apply per-command session rules. */
    const scope: ICommandScope = { ...call.scope, command: call.name }
    try {
      if (definition === undefined) throw new CatalogFailure(Code.commandUnknown)
      return await this.#run(definition, scope, call, input)
    } catch (error) {
      if (!isCatalogFailure(error)) {
        // Storage and other unexpected failures still leave a failure audit; the error itself
        // propagates unchanged (the exit answers 500).
        if (definition !== undefined && definition.kind === 'write')
          await this.#refusalAudit(definition, scope, call.principal, input, undefined, 'rejected')
        throw error
      }
      if (definition !== undefined)
        await this.#refusalAudit(
          definition,
          scope,
          call.principal,
          input,
          error,
          call.signal.aborted ? 'cancelled' : 'rejected'
        )
      return {
        status: error.status,
        body: failureBody(error),
        headers: error.headers,
        ...(call.principal.sessionInvalid === true ? { session: { clear: true } } : {})
      }
    }
  }

  /** Checks, then runs a read or a queued write. */
  async #run(
    definition: ICommandDefinition,
    scope: ICommandScope,
    call: ICommandCall,
    input: Readonly<Record<string, unknown>>
  ): Promise<ICommandAnswer> {
    await this.#gateCall(definition, scope, call.principal, input)
    /** Handler. */
    const handler = this.#handlers.get(definition.name) as ICommandHandler
    /** Deadline-or-disconnect signal. */
    const signal = AbortSignal.any([
      call.signal,
      AbortSignal.timeout(
        this.#options.deadlineMs ?? COMMAND_DEADLINE_MS[definition.name] ?? DEFAULT_DEADLINE_MS
      )
    ])
    if (definition.kind === 'read') {
      /** Read outcome. */
      const outcome = await handler.run(
        this.#context(this.#options.store.kv, call.principal, scope, signal),
        input as never
      )
      return this.#answerOf(outcome, call.principal)
    }
    /** Queue keys, computed outside the queue. */
    const keys =
      handler.queue === undefined
        ? this.#defaultKeys(scope, call.principal, input)
        : await handler.queue(this.#options.store.kv, call.principal, scope, input)
    /** Outcome or replayed answer. */
    const result = await this.#queue.run(keys, () =>
      this.#transact(definition, handler, scope, call.principal, input, signal, call.signal)
    )
    if ('replay' in result) return result.replay
    if ('refusal' in result) throw result.refusal
    await this.#afterCommit(result.outcome, signal)
    return this.#answerOf(result.outcome, call.principal)
  }

  /** Allow list, permission, provenance, idempotency key presence, schema and rate limit. */
  async #gateCall(
    definition: ICommandDefinition,
    scope: ICommandScope,
    principal: IResolvedPrincipal,
    input: Readonly<Record<string, unknown>>
  ): Promise<void> {
    /** Origin check of browser sessions. */
    const origin = this.#options.gate.origin(principal, definition.requires)
    if (!origin.ok) throw new CatalogFailure(origin.code)
    if (principal.sort === 'agent' && !definition.agent)
      throw new CatalogFailure(Code.commandAgentForbidden)
    /** Permission result. */
    const allowed = await this.#options.gate.check(
      this.#options.store.kv,
      principal,
      definition.requires,
      scope,
      input
    )
    if (!allowed.ok) throw new CatalogFailure(allowed.code)
    // Field requirements: the field count is fixed by the definition, so this is O(1) checks.
    for (const [field, requirement] of Object.entries(definition.fieldRequires ?? {})) {
      if (!(field in input)) continue
      /** Field result. */
      const fieldAllowed = await this.#options.gate.check(
        this.#options.store.kv,
        principal,
        requirement,
        scope,
        input
      )
      if (!fieldAllowed.ok) throw new CatalogFailure(fieldAllowed.code)
    }
    if (definition.kind === 'write' && hasAuthorKind(input))
      throw new CatalogFailure(Code.provenanceForbidden)
    if (
      definition.kind === 'write' &&
      definition.idempotency === 'key' &&
      input.idempotencyKey === undefined
    )
      throw new CatalogFailure(Code.idempotencyKeyRequired)
    /** Schema result. */
    const valid = definition.input['~standard'].validate(input) as {
      issues?: readonly { message: string; path?: readonly unknown[] }[]
    }
    if (valid.issues !== undefined)
      throw new CatalogFailure(Code.commandInputInvalid, { extra: { issues: issuesOf(valid) } })
    CommandEngine.#notePolicy(definition, input)
  }

  /**
   * Per-command note rules the schema cannot express: a required title (always, or with a label)
   * and an annotation with text or tags. Refusals are `VERSION_NOTE_INVALID` with field paths.
   */
  static #notePolicy(
    definition: ICommandDefinition,
    input: Readonly<Record<string, unknown>>
  ): void {
    /** Policy of the command. */
    const policy = VERSION_NOTE_POLICY[definition.name]
    /** Whether a title is needed. */
    const needed =
      policy === 'required' || (policy === 'requiredWithLabel' && input.label !== undefined)
    /** Title given. */
    const title = (input.note as { title?: unknown } | undefined)?.title
    if (needed && (typeof title !== 'string' || title.trim() === ''))
      throw new CatalogFailure(Code.versionNoteInvalid, {
        extra: { issues: [{ path: 'note.title', message: OrgText.titleRequired }] }
      })
    if (definition.name === 'history.annotate') {
      /** Annotation issues. */
      const issues = validateAnnotation(input.annotation)
      if (issues.some((issue) => issue.code === 'required'))
        throw new CatalogFailure(Code.versionNoteInvalid, {
          extra: { issues: [{ path: 'annotation', message: OrgText.annotationEmpty }] }
        })
    }
  }

  /** Refuses writes targeting archived or deleted projects (exempt state commands aside). */
  async #writable(
    tx: ICatalogKv,
    definition: ICommandDefinition,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<void> {
    if (
      definition.kind !== 'write' ||
      this.#options.facts === undefined ||
      this.#options.writableExempt?.has(definition.name) === true ||
      scope.tenant === undefined ||
      scope.workspace === undefined
    )
      return
    /** Target project id, if this command targets a project. */
    const project = writableProjectOf(definition, input)
    if (project === undefined) return
    /** Fact. */
    const fact = await this.#options.facts.get(tx, scope.tenant, scope.workspace, project)
    if (fact !== undefined && fact.state !== 'active')
      throw new CatalogFailure(Code.projectArchived)
  }

  /** Default queue key of a write: its project, workspace or tenant scope, else the account. */
  #defaultKeys(
    scope: ICommandScope,
    principal: IResolvedPrincipal,
    input: Readonly<Record<string, unknown>>
  ): string[] {
    if (
      scope.tenant !== undefined &&
      scope.workspace !== undefined &&
      typeof input.project === 'string'
    )
      return [StoreKey.projectScope(scope.tenant, scope.workspace, input.project)]
    if (scope.tenant !== undefined && scope.workspace !== undefined)
      return [StoreKey.workspaceScope(scope.tenant, scope.workspace)]
    if (scope.tenant !== undefined) return [StoreKey.tenant.scope(scope.tenant)]
    return [principal.id === '' ? 'id/service' : StoreKey.identity.user(principal.id)]
  }

  /** The handler's transaction: idempotency lookup, handler, idempotency record and audit. */
  async #transact(
    definition: ICommandDefinition,
    handler: ICommandHandler,
    scope: ICommandScope,
    principal: IResolvedPrincipal,
    input: Readonly<Record<string, unknown>>,
    signal: AbortSignal,
    clientSignal: AbortSignal
  ): Promise<
    | { readonly outcome: ICommandOutcome }
    | { readonly replay: ICommandAnswer }
    | { readonly refusal: CatalogFailure }
  > {
    // A disconnected client or an elapsed deadline stops the call before its commit point.
    if (signal.aborted || clientSignal.aborted) throw new CatalogFailure(Code.commandDeadline)
    return this.#options.store.transaction(async (tx) => {
      /** Idempotency key of the call, when the command keeps records. */
      const key =
        definition.idempotency === 'key' && typeof input.idempotencyKey === 'string'
          ? input.idempotencyKey
          : undefined
      /** Stored record key. */
      const recordKey = key === undefined ? undefined : this.#idemKey(scope, principal, key)
      /** Input hash. */
      const hash = inputHashOf(scope, input)
      if (recordKey !== undefined) {
        /** Earlier record. */
        const earlier = await tx.json<IIdempotencyRecord>(recordKey)
        // A record older than 24 hours is expired even before the cleanup deleted it.
        if (
          earlier !== undefined &&
          this.#options.clock() - Date.parse(earlier.at) < IDEMPOTENCY_TTL_MS
        ) {
          if (earlier.name !== definition.name || earlier.inputHash !== hash)
            throw new CatalogFailure(Code.idempotencyKeyReused)
          return { replay: { status: earlier.status, body: { ok: true, output: earlier.body } } }
        }
      }
      if (
        definition.kind === 'write' &&
        scope.tenant !== undefined &&
        scope.workspace !== undefined
      )
        await requireWorkspace(tx, scope.tenant, scope.workspace)
      await this.#writable(tx, definition, scope, input)
      if (
        definition.kind === 'write' &&
        principal.credentialHash !== undefined &&
        !this.#limiter.admit(principal.credentialHash, LIMITS.rate.writes, this.#options.clock())
      )
        throw new CatalogFailure(Code.rateLimited)
      /** Handler outcome, or a refusal whose writes are committed before it is answered. */
      let outcome: ICommandOutcome
      try {
        outcome = await handler.run(this.#context(tx, principal, scope, signal), input as never)
      } catch (error) {
        if (isCatalogFailure(error) && error.keepWrites) return { refusal: error }
        if (signal.aborted) throw new CatalogFailure(Code.commandDeadline, { cause: error })
        throw error
      }
      // Past the deadline or after the client left, nothing of the handler is committed.
      if (signal.aborted) throw new CatalogFailure(Code.commandDeadline)
      if (recordKey !== undefined && key !== undefined)
        await this.#writeIdempotency(tx, scope, principal, key, recordKey, {
          name: definition.name,
          inputHash: hash,
          status: 200,
          body: redactSecrets(this.#entries.get(definition.name)?.output, outcome.output),
          at: new Date(this.#options.clock()).toISOString()
        })
      /** Audit scope. */
      const auditScope =
        outcome.audit === null ? null : (outcome.audit ?? routeAuditScope(definition, scope, input))
      if (auditScope !== null && auditScope !== undefined)
        await this.#writeAudit(
          tx,
          definition,
          principal,
          auditScope,
          outcome.targets ?? [],
          'ok',
          undefined,
          outcome.auditPrincipal
        )
      return { outcome }
    })
  }

  /**
   * Key of an idempotency record: service-level under `id/`, others under the route tenant and
   * workspace.
   */
  #idemKey(scope: ICommandScope, principal: IResolvedPrincipal, key: string): string {
    /** Principal id or a fixed name for app-client calls. */
    const who = principal.id === '' ? 'app' : principal.id
    return scope.tenant === undefined
      ? StoreKey.identity.idem(who, key)
      : StoreKey.tenant.idem(scope.tenant, who, key, scope.workspace)
  }

  /**
   * Writes one idempotency record and its expiry index entry, and deletes this principal's records
   * that expired (scanning only expired index entries, so work is linear in deletions).
   */
  async #writeIdempotency(
    tx: ICatalogKv,
    scope: ICommandScope,
    principal: IResolvedPrincipal,
    key: string,
    recordKey: string,
    record: IIdempotencyRecord
  ): Promise<void> {
    /** Principal id or the app name. */
    const who = principal.id === '' ? 'app' : principal.id
    /** Now. */
    const now = this.#options.clock()
    /** Expiry prefix of the principal. */
    const prefix =
      scope.tenant === undefined
        ? StoreKey.identity.idemExpPrefix(who)
        : StoreKey.tenant.idemExpPrefix(scope.tenant, who)
    for (const expired of await tx.scan<string>(prefix, {
      until: `${prefix}${new Date(now).toISOString()}\uffff`
    })) {
      /** Live record at the indexed key; deleted only when still expired. */
      const live = await tx.json<IIdempotencyRecord>(expired.value)
      if (live !== undefined && now - Date.parse(live.at) >= IDEMPOTENCY_TTL_MS)
        await tx.remove(expired.value)
      await tx.remove(expired.key)
    }
    /** Expiry time. */
    const expires = new Date(now + IDEMPOTENCY_TTL_MS).toISOString()
    await tx.put(recordKey, record)
    await tx.put(
      scope.tenant === undefined
        ? StoreKey.identity.idemExp(who, expires, key)
        : StoreKey.tenant.idemExp(scope.tenant, who, expires, key, scope.workspace),
      recordKey
    )
  }

  /** Writes one audit record of the call into `scope`. */
  async #writeAudit(
    tx: ICatalogKv,
    definition: ICommandDefinition,
    principal: IResolvedPrincipal,
    scope: IAuditScope | undefined,
    targets: readonly IAuditTarget[],
    outcome: 'ok' | 'rejected' | 'cancelled',
    code?: string,
    auditPrincipal?: IAuditPrincipal
  ): Promise<void> {
    if (scope === undefined) return
    /** Record without scope fields. */
    const entry: IAuditEntry = {
      at: new Date(this.#options.clock()).toISOString(),
      principal: auditPrincipal?.id ?? (principal.id === '' ? principal.sort : principal.id),
      actor: auditPrincipal?.actor ?? principal.actor,
      authorKind: principal.sort === 'agent' ? 'agent' : 'human',
      command: definition.name,
      action: 'command',
      targets,
      outcome,
      ...(code === undefined ? {} : { code }),
      ...(principal.credential === undefined ? {} : { credential: principal.credential }),
      ...(principal.credentialId === undefined ? {} : { credentialId: principal.credentialId })
    }
    await this.#options.audit.append(tx, scope, entry)
  }

  /**
   * Failure audit of a refused call, in its own transaction through the scope queue. Cross-tenant
   * style refusals (`SCOPE_NOT_FOUND`) go only to the caller's home tenant; callers without one,
   * and calls without a resolvable principal, only reach the service log. Failures to write are
   * reported, never rethrown.
   */
  async #refusalAudit(
    definition: ICommandDefinition,
    scope: ICommandScope,
    principal: IResolvedPrincipal,
    input: Readonly<Record<string, unknown>>,
    failure: CatalogFailure | undefined,
    outcome: 'rejected' | 'cancelled'
  ): Promise<void> {
    if ((principal.sort === 'none' || principal.sort === 'app') && failure?.audit === undefined)
      return
    if (
      definition.kind === 'read' &&
      failure?.code !== Code.authForbidden &&
      failure?.code !== Code.commandAgentForbidden
    )
      return
    /** Target scope. */
    let target: IAuditScope | undefined = failure?.audit
    if (target === undefined && failure?.code === Code.scopeNotFound)
      target = principal.homeTenant === undefined ? undefined : { tenant: principal.homeTenant }
    else if (
      target === undefined &&
      (principal.agentToken !== undefined || principal.personalToken !== undefined) &&
      scope.tenant !== undefined &&
      scope.tenant !== principal.homeTenant
    )
      // A token of another tenant (refused by the allow list before any scope check) is audited
      // only in its own tenant; nothing is written into the tenant the URL names.
      target = principal.homeTenant === undefined ? undefined : { tenant: principal.homeTenant }
    else if (target === undefined) target = routeAuditScope(definition, scope, input)
    if (target === undefined) {
      this.#options.log(CommandText.refusalUnaudited, {
        command: definition.name,
        code: failure?.code
      })
      return
    }
    /** Fixed scope for the queued task. */
    const audited = target
    try {
      await this.#queue.run([queueKeyOf(audited)], () =>
        this.#writeRefusalInTx(definition, principal, audited, outcome, failure)
      )
    } catch (error) {
      this.#options.log(CommandText.auditFailed, { command: definition.name, error: String(error) })
    }
  }

  /** Writes one refusal audit entry inside a storage transaction. */
  #writeRefusalInTx(
    definition: ICommandDefinition,
    principal: IResolvedPrincipal,
    audited: IAuditScope,
    outcome: 'rejected' | 'cancelled',
    failure: CatalogFailure | undefined
  ): Promise<void> {
    return this.#options.store.transaction((tx) =>
      this.#writeAudit(
        tx,
        definition,
        principal,
        audited,
        [],
        outcome,
        outcome === 'cancelled' ? undefined : failure?.code,
        failure?.auditPrincipal
      )
    )
  }

  /** Runs post-commit tasks; each failure is reported to the service log. */
  async #afterCommit(outcome: ICommandOutcome, signal: AbortSignal): Promise<void> {
    for (const task of outcome.afterCommit ?? [])
      try {
        await task(signal)
      } catch (error) {
        this.#options.log(CommandText.afterCommitFailed, { error: String(error) })
      }
  }

  /** Success answer of an outcome, with session headers (a slid session adds its max age). */
  #answerOf(outcome: ICommandOutcome, principal: IResolvedPrincipal): ICommandAnswer {
    /** Session headers. */
    const session: ISessionHeaders | undefined =
      outcome.session ??
      (principal.slidMaxAge === undefined ? undefined : { maxAgeSeconds: principal.slidMaxAge })
    return {
      status: 200,
      body: { ok: true, output: outcome.output },
      ...(session === undefined ? {} : { session }),
      ...(outcome.headers === undefined ? {} : { headers: outcome.headers })
    }
  }

  /** Handler context of one call. */
  #context(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    signal: AbortSignal
  ): ICommandContext {
    return {
      tx,
      store: this.#options.store,
      principal,
      scope,
      signal,
      now: () => new Date(this.#options.clock()).toISOString()
    }
  }
}
