import type {
  ICommandCatalogEntry,
  ICommandDefinition,
  ICommandInput
} from '@migaia/part-contract/commands'
import type { AuditTrail } from '../audit.ts'
import { CatalogFailure, Code } from '../failure.ts'
import { checkDemoPrivacyScope } from '../identity/demo-access.ts'
import type { IResolvedPrincipal } from '../identity/types.ts'
import type { ICatalogKv } from '../store.ts'
import type {
  ICommandContext,
  ICommandHandlers,
  ICommandOutcome,
  ICommandScope
} from './context.ts'
import type { CommandEngine, IPermissionGate } from './engine.ts'

/** Narrowing scope of a listing (`commands.list` input `scope`). */
type INarrow = { readonly workspace: string; readonly project?: string }

/** True for a caller whose listing at the service exit also covers its token's tenant. */
function isTokenCaller(principal: IResolvedPrincipal): boolean {
  return principal.agentToken !== undefined || principal.personalToken !== undefined
}

/** Tenant of a token caller. */
function tokenTenantOf(principal: IResolvedPrincipal): string | undefined {
  return principal.agentToken?.tenant ?? principal.personalToken?.tenant
}

/**
 * Builds command listings for `GET …/commands` and `commands.list`, which share this one path. A
 * listing contains the catalog entries of every command on the exit the caller may call: the agent
 * allow list first, then identity's `listable` judgement. Route scope wins: a narrowing `scope`
 * must lie inside the route scope (and, for tokens at the service exit, inside the token's tenant),
 * otherwise the listing is `SCOPE_NOT_FOUND` before anything is listed. The definition count is a
 * contract constant, so work is linear in the caller's visible workspaces.
 */
export class CommandLister {
  /** Engine owning definitions and catalog entries. */
  readonly #engine: CommandEngine
  /** Identity gate. */
  readonly #gate: IPermissionGate

  /** Binds the lister to the engine and gate. */
  constructor(engine: CommandEngine, gate: IPermissionGate) {
    this.#engine = engine
    this.#gate = gate
  }

  /** Entries the caller may call on the exit of `scope`, optionally narrowed. */
  async list(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    narrow?: INarrow
  ): Promise<ICommandCatalogEntry[]> {
    if (scope.level === 'service' && isTokenCaller(principal))
      return this.#tokenListing(tx, principal, narrow)
    if (
      narrow !== undefined &&
      scope.workspace !== undefined &&
      narrow.workspace !== scope.workspace
    )
      throw new CatalogFailure(Code.scopeNotFound)
    if (narrow !== undefined && scope.workspace === undefined && scope.level !== 'tenant')
      throw new CatalogFailure(Code.scopeNotFound)
    if (
      narrow !== undefined &&
      scope.tenant !== undefined &&
      !(await this.#visible(tx, principal, scope.tenant, narrow))
    )
      throw new CatalogFailure(Code.scopeNotFound)
    /** Entries. */
    const entries: ICommandCatalogEntry[] = []
    for (const definition of this.#engine.definitions()) {
      if (!this.#onExit(definition, scope.level)) continue
      if (await this.#allowed(tx, principal, definition, scope, narrow))
        this.#push(entries, definition)
    }
    return entries
  }

  /** Service-exit listing of a token: service commands plus its tenant's commands it can call. */
  async #tokenListing(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    narrow?: INarrow
  ): Promise<ICommandCatalogEntry[]> {
    /** Token tenant. */
    const tenant = tokenTenantOf(principal) as string
    if (narrow !== undefined && !(await this.#visible(tx, principal, tenant, narrow)))
      throw new CatalogFailure(Code.scopeNotFound)
    /** Workspaces to try for workspace and project commands. */
    const workspaces =
      narrow === undefined
        ? await this.#gate.visibleWorkspaces(tx, principal, tenant)
        : [narrow.workspace]
    /** Entries. */
    const entries: ICommandCatalogEntry[] = []
    for (const definition of this.#engine.definitions()) {
      if (principal.sort === 'agent' && !definition.agent) continue
      if (definition.level === 'service' || definition.everyLevel === true) {
        if (await this.#allowed(tx, principal, definition, { level: 'service' }, undefined))
          this.#push(entries, definition)
        continue
      }
      if (definition.level === 'tenant') {
        if (
          narrow === undefined &&
          (await this.#allowed(tx, principal, definition, { level: 'tenant', tenant }, undefined))
        )
          this.#push(entries, definition)
        continue
      }
      for (const workspace of workspaces)
        if (
          await this.#allowed(
            tx,
            principal,
            definition,
            { level: 'workspace', tenant, workspace },
            narrow
          )
        ) {
          this.#push(entries, definition)
          break
        }
    }
    return entries
  }

  /** True when a definition is listed on an exit level. */
  #onExit(definition: ICommandDefinition, level: ICommandScope['level']): boolean {
    return this.#engine.definitionOn(definition.name, level) !== undefined
  }

  /** Allow list plus identity's listing judgement. */
  async #allowed(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    definition: ICommandDefinition,
    scope: ICommandScope,
    narrow: INarrow | undefined
  ): Promise<boolean> {
    if (principal.sort === 'agent' && !definition.agent) return false
    return this.#gate.listable(
      tx,
      principal,
      definition.requires,
      { ...scope, command: definition.name },
      narrow
    )
  }

  /** True when the caller can see the workspace (and project, when given) in `tenant`. */
  async #visible(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    narrow: INarrow
  ): Promise<boolean> {
    if (narrow.project !== undefined) {
      /** Project visibility result. */
      const project = await this.#gate.check(
        tx,
        principal,
        { kind: 'project', access: 'read' },
        { level: 'workspace', tenant, workspace: narrow.workspace },
        { project: narrow.project }
      )
      return project.ok
    }
    /** Workspace visibility result. */
    const workspace = await this.#gate.check(
      tx,
      principal,
      { kind: 'workspace', access: 'read' },
      { level: 'workspace', tenant, workspace: narrow.workspace },
      {}
    )
    return workspace.ok
  }

  /** Appends the catalog entry of a definition. */
  #push(entries: ICommandCatalogEntry[], definition: ICommandDefinition): void {
    /** Entry. */
    const entry = this.#engine.entryOf(definition.name)
    if (entry !== undefined) entries.push(entry)
  }
}

/** Handler table of `commands.list`; the lister is bound once the engine exists. */
export class MiscHandlers {
  /** Lister, set after the engine is constructed. */
  #lister: CommandLister | undefined

  /** Binds the lister. */
  bind(lister: CommandLister): void {
    this.#lister = lister
  }

  /** The handler table. */
  table(): ICommandHandlers {
    return {
      'commands.list': {
        run: (context, input: { readonly scope?: INarrow }) => this.#list(context, input)
      }
    }
  }

  /** `commands.list`: the same listing as `GET …/commands`. */
  async #list(
    context: ICommandContext,
    input: { readonly scope?: INarrow }
  ): Promise<ICommandOutcome> {
    /** Bound lister. */
    const lister = this.#lister as CommandLister
    return {
      output: {
        commands: await lister.list(context.tx, context.principal, context.scope, input.scope)
      }
    }
  }
}

/**
 * `audit.list`: the route workspace's audit records of the tenant, filtered and paged by the audit
 * trail (project, principal or source index when given).
 */
export class AuditCommands {
  /** Audit trail. */
  readonly #audit: AuditTrail

  /** Binds the trail. */
  constructor(audit: AuditTrail) {
    this.#audit = audit
  }

  /** Handler table. */
  table(): ICommandHandlers {
    return {
      'audit.list': { run: (c, i: ICommandInput<'audit.list'>) => this.list(c, i) }
    }
  }

  /** One page. */
  async list(
    context: ICommandContext,
    input: ICommandInput<'audit.list'>
  ): Promise<ICommandOutcome> {
    /** Target tenant id. */
    const tenant = context.scope.tenant as string
    /** Filter fields given. */
    const { limit, cursor, ...filter } = input
    const page = await this.#audit.list(
      context.tx,
      tenant,
      { ...filter, workspace: context.scope.workspace as string },
      { limit: limit ?? 50, ...(cursor === undefined ? {} : { cursor }) }
    )
    const demoPrivacy = await checkDemoPrivacyScope(context.tx, tenant, context.principal.id)
    if (demoPrivacy.isDemoRestricted) {
      const items = page.items.filter(
        (rec) => demoPrivacy.ownerIds.has(rec.principal) || rec.principal === context.principal.id
      )
      return { output: { ...page, items } }
    }
    return { output: page }
  }
}
