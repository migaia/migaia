import { isPlatformId, isScopedMaterialId } from '@migaia/part-contract'
import {
  Commands,
  GrantAccess,
  parseVersionRef,
  SessionApp,
  TenantRole,
  type ICommandRequirement
} from '@migaia/part-contract/commands'
import type { ICommandScope } from '../commands/context.ts'
import type { IPartCatalogErrorCode } from '../error-code.ts'
import { Code } from '../failure.ts'
import type { ICatalogKv } from '../store.ts'
import { StoreKey } from '../text.ts'
import { projectImplied, readGrant, workspaceImplied, type IGrantHolder } from './grants.ts'
import { ROLE_RANK, tenantRoleOf } from './tenants.ts'
import type {
  IPermissionResult,
  IProjectFact,
  IProjectFacts,
  IResolvedPrincipal,
  IScopeShape
} from './types.ts'
import type { WorkspaceRecords } from './workspaces.ts'

/** Passing result. */
const OK: IPermissionResult = { ok: true }

/** Refusal of one code. */
function no(code: IPartCatalogErrorCode): IPermissionResult {
  return { ok: false, code }
}

/** Every access value; the full set tenant owners and admins hold. */
const ALL_ACCESS: readonly GrantAccess[] = Object.values(GrantAccess)

/** Byte route ids an editor session may call (bound project reads/pushes + sibling library reads). */
const EDITOR_BYTE_ROUTES: ReadonlySet<string> = new Set([
  'assetRead',
  'treeRead',
  'treeBlobRead',
  'treePush',
  'projectMap',
  'projectMapNode',
  'platformIntegrationsList',
  'projectIntegrationsList',
  'materialCenterList',
  'materialCenterDetail',
  'buildsList',
  'libraryRead'
])

/** Byte routes where an editor session may also read sibling library projects in `bound.workspace`. */
const EDITOR_SIBLING_READS: ReadonlySet<string> = new Set(['treeRead', 'treeBlobRead'])

/** Service commands an editor session may call. */
const EDITOR_SERVICE: ReadonlySet<string> = new Set(['auth.me', 'auth.logout'])

/** Byte route ids that read (all others write). */
const BYTE_READS: ReadonlySet<string> = new Set([
  'assetRead',
  'envArtifactRead',
  'avatarRead',
  'treeRead',
  'treeBlobRead',
  'projectMap',
  'projectMapNode',
  'platformIntegrationsList',
  'projectIntegrationsList',
  'materialCenterList',
  'materialCenterDetail',
  'buildsList',
  'libraryRead',
  'presetList',
  'presetListCmd',
  'deliveryListBuildsCmd'
])

/** True for a string that matches the id syntax (anything else is "not visible"). */
function isId(value: unknown): value is string {
  return typeof value === 'string' && isPlatformId(value)
}

/** True when a command (or byte route) writes. */
function isWrite(command: string | undefined): boolean {
  if (command === undefined) return false
  /** Definition, for commands. */
  const definition = (Commands as Readonly<Record<string, { kind: string } | undefined>>)[command]
  if (definition !== undefined) return definition.kind === 'write'
  return !BYTE_READS.has(command)
}

/** Grant holder of a principal (users and agents hold grants). */
function holderOf(principal: IResolvedPrincipal): {
  readonly kind: IGrantHolder
  readonly id: string
} {
  return { kind: principal.sort === 'agent' ? 'agent' : 'user', id: principal.id }
}

/** Token narrowing scope of the caller, when its credential is a narrowed token. */
function tokenScopeOf(principal: IResolvedPrincipal): IScopeShape | undefined {
  return principal.agentToken?.scope ?? principal.personalToken?.scope
}

/** Tenant of the caller's token, when its credential is a token. */
function tokenTenantOf(principal: IResolvedPrincipal): string | undefined {
  return principal.agentToken?.tenant ?? principal.personalToken?.tenant
}

/** True when a target lies inside a token's narrowing scope. */
function insideTokenScope(
  scope: IScopeShape | undefined,
  workspace: string,
  project?: string
): boolean {
  if (scope === undefined) return true
  if (scope.workspace !== workspace) return false
  return scope.project === undefined || project === undefined || scope.project === project
}

/**
 * Material scope an input names: an explicit scope reference, the material id/root, the project, or
 * the route workspace.
 */
function materialTarget(input: Readonly<Record<string, unknown>>): {
  readonly level: 'tenant' | 'workspace' | 'project'
  readonly id?: string
} {
  /** Explicit scope reference (`material.create`). */
  const ref = input.scope as { level?: unknown; id?: unknown } | undefined
  if (typeof ref === 'object' && ref !== null && typeof ref.level === 'string')
    return {
      level: ref.level as 'tenant' | 'workspace' | 'project',
      ...(typeof ref.id === 'string' ? { id: ref.id } : {})
    }
  // A material id or graph root names its own scope (`t-<T>.`, `w-<W>.`, `p-<P>.`); string parsing only.
  /** Scoped material id from `input.id` or `input.root`. */
  const scoped =
    typeof input.id === 'string' && isScopedMaterialId(input.id)
      ? input.id
      : typeof input.root === 'string' && isScopedMaterialId(input.root)
        ? input.root
        : undefined
  if (scoped !== undefined)
    return {
      level: MATERIAL_LEVEL[scoped[0] as keyof typeof MATERIAL_LEVEL],
      id: scoped.slice(2, scoped.indexOf('.'))
    }
  if (input.project !== undefined)
    return { level: 'project', ...(typeof input.project === 'string' ? { id: input.project } : {}) }
  return { level: 'workspace' }
}

/** Scope level of a material id's prefix letter; a fixed table of three. */
const MATERIAL_LEVEL = { t: 'tenant', w: 'workspace', p: 'project' } as const

/** Collaborators of the checker. */
export type IPermissionCheckerOptions = {
  /** Project facts port implemented by catalog-org. */
  readonly facts: IProjectFacts
  readonly workspaces: WorkspaceRecords
  /** Registered app origins. */
  readonly origins: { readonly console: string; readonly editor?: string }
}

/**
 * The one permission gate: every command (through the engine) and every byte route (through the
 * exits) is checked here, from stored roles and grants on every call, never cached. Results are
 * pass, invisible (`SCOPE_NOT_FOUND`, the same body as a missing scope) or visible but not allowed
 * (`AUTH_FORBIDDEN`); missing or app-only credentials are `AUTH_REQUIRED`. Each check reads O(1)
 * keys plus one project fact.
 */
export class PermissionChecker {
  /** Project facts port. */
  readonly #facts: IProjectFacts
  /** Workspace records. */
  readonly #workspaces: WorkspaceRecords
  /** App origins. */
  readonly #origins: { readonly console: string; readonly editor?: string }

  /** Binds the checker to its collaborators. */
  constructor(options: IPermissionCheckerOptions) {
    this.#facts = options.facts
    this.#workspaces = options.workspaces
    this.#origins = options.origins
  }

  /**
   * Browser origin check: token requests pass; a public command with an app client credential needs
   * the console app, without one the console origin; a session without a matching app client needs
   * `Origin` equal to the session's registered origin.
   */
  origin(principal: IResolvedPrincipal, requirement: ICommandRequirement): IPermissionResult {
    if (principal.agentToken !== undefined || principal.personalToken !== undefined) return OK
    if (requirement.kind === 'public') {
      if (
        principal.appClient === SessionApp.editor ||
        principal.session?.record.app === SessionApp.editor
      )
        return no(Code.authForbidden)
      if (principal.appClient === SessionApp.console) return OK
      return principal.origin === this.#origins.console ? OK : no(Code.originRejected)
    }
    if (principal.session === undefined) return OK
    if (principal.appClient === principal.session.record.app) return OK
    return principal.origin === principal.session.record.origin ? OK : no(Code.originRejected)
  }

  /** The single permission check of a requirement on a scope. */
  async check(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<IPermissionResult> {
    if (principal.session?.record.app === SessionApp.editor) {
      /** Editor allow list result, enforced before public or authenticated shortcuts. */
      const editor = await this.#editorScope(tx, principal, requirement, scope, input)
      if (editor !== undefined) return editor
    }
    /** Credential-kind result, decided without reading any scope. */
    const credential = this.#credential(principal, requirement, scope)
    if (credential !== undefined) return credential
    return this.#requirement(tx, principal, requirement, scope, input)
  }

  /**
   * Decisions that depend only on the credential: no credential, app-only credentials, token and
   * session restrictions. Undefined means "continue with the scope".
   */
  #credential(
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope
  ): IPermissionResult | undefined {
    if (requirement.kind === 'public') return OK
    if (principal.sort === 'none') return no(Code.authRequired)
    if (principal.sort === 'app')
      return requirement.kind === 'appClient'
        ? principal.appClient === requirement.app
          ? OK
          : no(Code.authForbidden)
        : no(Code.authRequired)
    if (requirement.kind === 'appClient') return no(Code.authForbidden)
    /** Token tenant, for token callers. */
    const tokenTenant = tokenTenantOf(principal)
    if (tokenTenant !== undefined) {
      if (scope.tenant !== undefined && scope.tenant !== tokenTenant) return no(Code.scopeNotFound)
      if (scope.level === 'service' && requirement.kind !== 'authenticated')
        return no(Code.authForbidden)
      if (requirement.kind === 'user' || requirement.kind === 'projectDelete')
        return no(Code.authForbidden)
      if ('app' in requirement && requirement.app !== undefined) return no(Code.authForbidden)
    }
    if (principal.personalToken !== undefined) return this.#patCredential(principal, scope)
    if (principal.session !== undefined && principal.session.record.app !== SessionApp.editor)
      if (
        'app' in requirement &&
        requirement.app !== undefined &&
        requirement.app !== principal.session.record.app
      )
        return no(Code.authForbidden)
    return undefined
  }

  /** Personal token limits: no account, organisation write or entry commands; read tokens only read. */
  #patCredential(
    principal: IResolvedPrincipal,
    scope: ICommandScope
  ): IPermissionResult | undefined {
    /** Command name. */
    const command = scope.command ?? ''
    /** Whether the command writes. */
    const write = isWrite(scope.command)
    if (command.startsWith('auth.') || command.startsWith('editor.')) return no(Code.authForbidden)
    if (command.startsWith('org.') && write) return no(Code.authForbidden)
    if (write && principal.personalToken?.access === 'read') return no(Code.authForbidden)
    return undefined
  }

  /**
   * The editor-session allow list: only the bound project's commands, `auth.me` and `auth.logout`,
   * and the bound project's draft module and asset reads. The credential kind is judged before the
   * scope, so a refused exit answers `AUTH_FORBIDDEN` whatever the scope.
   */
  async #editorScope(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<IPermissionResult | undefined> {
    /** Binding. */
    const bound = principal.session?.record.bound
    /** Command or route. */
    const command = scope.command ?? ''
    if (bound === undefined) return no(Code.authForbidden)
    if (scope.level === 'service')
      return EDITOR_SERVICE.has(command) ? undefined : no(Code.authForbidden)
    if (scope.level === 'tenant') return no(Code.authForbidden)
    /** Byte route (not a contract command and not an internal visibility check). */
    const isByte = command !== '' && !(command in Commands)
    if (isByte && !EDITOR_BYTE_ROUTES.has(command)) return no(Code.authForbidden)
    if (!isByte) {
      if ('app' in requirement && requirement.app !== undefined) return no(Code.authForbidden)
      if (!['project', 'release', 'material', 'versionTarget'].includes(requirement.kind))
        return no(Code.authForbidden)
    }
    if (scope.tenant !== bound.tenant || scope.workspace !== bound.workspace)
      return no(Code.scopeNotFound)
    if (requirement.kind === 'material') {
      /** Material scope. */
      const target = materialTarget(input)
      if (isWrite(command) && (target.level !== 'project' || target.id !== bound.project))
        return no(Code.authForbidden)
      if (target.level === 'project' && target.id !== bound.project) return no(Code.scopeNotFound)
      if (input.project !== undefined && input.project !== bound.project)
        return no(Code.scopeNotFound)
      return undefined
    }
    if (requirement.kind === 'versionTarget') {
      /** Parsed reference. */
      const ref = typeof input.ref === 'string' ? parseVersionRef(input.ref) : undefined
      if (ref?.type === 'revision') {
        /** Material scope targeted by the revision reference. */
        const target = materialTarget({ id: ref.materialId })
        if (target.level === 'project' && target.id === bound.project) return undefined
        return target.level === 'project' ? no(Code.scopeNotFound) : no(Code.authForbidden)
      }
    }
    if (input.project !== undefined && input.project !== bound.project) {
      if (EDITOR_SIBLING_READS.has(command) && typeof input.project === 'string') {
        const siblingPrefix = `t/${bound.tenant}/w/${bound.workspace}/p/${input.project}`
        const sibling = await tx.json<{ readonly kind?: string }>(StoreKey.p.record(siblingPrefix))
        if (sibling?.kind === 'library') return undefined
      }
      return no(Code.scopeNotFound)
    }
    return undefined
  }

  /** The requirement itself, by kind. */
  async #requirement(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<IPermissionResult> {
    switch (requirement.kind) {
      case 'authenticated':
        return this.#authenticated(tx, principal, scope)
      case 'user':
        return principal.sort === 'user' && principal.session !== undefined
          ? OK
          : no(Code.authForbidden)
      case 'tenant':
        return this.#tenant(tx, principal, scope, requirement.role)
      case 'workspace':
        return this.#workspace(tx, principal, scope, requirement.access)
      case 'project':
        return this.#project(tx, principal, scope, input.project, requirement.access)
      case 'release':
        return this.#release(tx, principal, scope, input)
      case 'material':
        return this.#material(tx, principal, scope, input, requirement.access)
      case 'versionTarget':
        return this.#versionTarget(tx, principal, scope, input)
      case 'projectDelete':
        return this.#projectDelete(tx, principal, scope, input.project)
      default:
        return no(Code.authForbidden)
    }
  }

  /**
   * Authenticated requirement: service passes; tenant requires membership; workspace requires read
   * visibility.
   */
  async #authenticated(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope
  ): Promise<IPermissionResult> {
    if (scope.level === 'service') return OK
    if (scope.level === 'tenant') {
      if (!isId(scope.tenant)) return no(Code.scopeNotFound)
      /** Standing in the route tenant. */
      const standing = await this.#tenantStanding(tx, principal, scope.tenant)
      return standing.inside ? OK : no(Code.scopeNotFound)
    }
    return this.#workspace(tx, principal, scope, GrantAccess.read)
  }

  /** Tenant role requirement; agents and narrowed tokens meet only `member` reads of their tenant. */
  async #tenant(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    role: TenantRole
  ): Promise<IPermissionResult> {
    if (!isId(scope.tenant)) return no(Code.scopeNotFound)
    if (principal.sort === 'agent')
      return role === TenantRole.member && !isWrite(scope.command) ? OK : no(Code.authForbidden)
    /** Caller's role. */
    const held = await tenantRoleOf(tx, scope.tenant, principal.id)
    if (held === undefined) return no(Code.scopeNotFound)
    if (
      tokenScopeOf(principal) !== undefined &&
      (isWrite(scope.command) || role !== TenantRole.member)
    )
      return no(Code.authForbidden)
    return ROLE_RANK[held] >= ROLE_RANK[role] ? OK : no(Code.authForbidden)
  }

  /**
   * Whether the caller is inside the tenant at all and whether it is a tenant owner or admin
   * (agents: inside when the tenant is their token's).
   */
  async #tenantStanding(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string
  ): Promise<{ readonly inside: boolean; readonly admin: boolean }> {
    if (principal.sort === 'agent')
      return { inside: tokenTenantOf(principal) === tenant, admin: false }
    /** Role. */
    const role = await tenantRoleOf(tx, tenant, principal.id)
    return {
      inside: role !== undefined,
      admin: role === TenantRole.owner || role === TenantRole.admin
    }
  }

  /**
   * Effective access of the caller on a workspace (and optionally one project) by the inheritance
   * rules: tenant owner/admin hold everything; workspace grants pass to its projects; project
   * grants only add. Undefined when the caller is not inside the tenant. O(1) key reads.
   */
  async effectiveAccess(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    project?: string
  ): Promise<Set<GrantAccess> | undefined> {
    /** Tenant standing. */
    const standing = await this.#tenantStanding(tx, principal, tenant)
    if (!standing.inside) return undefined
    if (standing.admin) return new Set(ALL_ACCESS)
    /** Holder. */
    const holder = holderOf(principal)
    /** Workspace grant. */
    const workspaceGrant = await readGrant(tx, tenant, holder.kind, holder.id, { workspace })
    /** Access set. */
    const access = workspaceImplied(workspaceGrant?.access ?? [])
    if (project !== undefined) {
      /** Project grant. */
      const projectGrant = await readGrant(tx, tenant, holder.kind, holder.id, {
        workspace,
        project
      })
      for (const value of projectImplied(projectGrant?.access ?? [])) access.add(value)
    }
    return access
  }

  /** True when the caller holds any project grant inside the workspace. */
  async #hasProjectGrant(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string
  ): Promise<boolean> {
    /** Holder. */
    const holder = holderOf(principal)
    /** Project grants prefix in the workspace. */
    const prefix = `${StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)}p/${encodeURIComponent(workspace)}/`
    return (await tx.scan(prefix, { limit: 1 })).length > 0
  }

  /** True when any project grant inside the workspace implies at least one access in `wanted`. */
  async #hasProjectGrantAccess(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    wanted: readonly GrantAccess[]
  ): Promise<boolean> {
    /** Holder. */
    const holder = holderOf(principal)
    /** Project grants prefix in the workspace. */
    const prefix = `${StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)}p/${encodeURIComponent(workspace)}/`
    for (const entry of await tx.scan<{ readonly access: readonly GrantAccess[] }>(prefix)) {
      /** Implied access values of this project grant. */
      const implied = projectImplied(entry.value.access)
      for (const value of wanted) if (implied.has(value)) return true
    }
    return false
  }

  /** True when the caller holds the delete right on at least one project in the workspace. */
  async #hasAnyDeleteRight(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    workspaceAccess: Set<GrantAccess>
  ): Promise<boolean> {
    if (principal.sort !== 'user' || principal.personalToken !== undefined) return false
    if (workspaceAccess.has(GrantAccess.admin)) return true
    if (workspaceAccess.has(GrantAccess.read)) {
      // Fixed two-state pass over active/archived and deleted projects.
      for (const deleted of [false, true]) {
        /** Pagination cursor across workspace project facts. */
        let cursor: string | undefined
        while (true) {
          /** Current page of project facts. */
          const page = await this.#facts.list(tx, tenant, workspace, {
            deleted,
            limit: 200,
            ...(cursor === undefined ? {} : { cursor })
          })
          for (const fact of page.items)
            if (this.#deleteRight(principal, fact, workspaceAccess)) return true
          if (page.cursor === undefined) break
          cursor = page.cursor
        }
      }
      return false
    }
    for (const fact of await this.#grantedFacts(tx, principal, tenant, workspace)) {
      /** Effective access on the granted project. */
      const projectAccess = await this.effectiveAccess(tx, principal, tenant, workspace, fact.id)
      if (projectAccess !== undefined && this.#deleteRight(principal, fact, projectAccess))
        return true
    }
    return false
  }

  /** Workspace requirement; `read` is also met by a project grant inside the workspace. */
  async #workspace(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    access: GrantAccess
  ): Promise<IPermissionResult> {
    if (!isId(scope.tenant) || !isId(scope.workspace)) return no(Code.scopeNotFound)
    /** Token narrowing scope, if any. */
    const tokenScope = tokenScopeOf(principal)
    if (!insideTokenScope(tokenScope, scope.workspace)) return no(Code.scopeNotFound)
    if ((await this.#workspaces.get(tx, scope.tenant, scope.workspace)) === undefined)
      return no(Code.scopeNotFound)
    /** Effective access. */
    const held = await this.effectiveAccess(tx, principal, scope.tenant, scope.workspace)
    if (held === undefined) return no(Code.scopeNotFound)
    if (!(await this.#workspaceVisible(tx, principal, scope.tenant, scope.workspace, held)))
      return no(Code.scopeNotFound)
    if (access === GrantAccess.read) return OK
    if (tokenScope?.project !== undefined) return no(Code.authForbidden)
    return held.has(access) ? OK : no(Code.authForbidden)
  }

  /**
   * The one visibility rule for a workspace the caller already stands in (`held` is its effective
   * workspace access). A project-narrowed token sees the workspace only while it reads the narrowed
   * project; any other caller sees it through workspace read or any project grant inside it.
   * Command checks and `visibleWorkspaces` both use this rule, so a listing never shows a workspace
   * that a direct read of it would hide.
   */
  async #workspaceVisible(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    held: ReadonlySet<GrantAccess>
  ): Promise<boolean> {
    /** Token narrowing scope, if any. */
    const tokenScope = tokenScopeOf(principal)
    if (!insideTokenScope(tokenScope, workspace)) return false
    if (tokenScope?.project !== undefined)
      return (
        (await this.effectiveAccess(tx, principal, tenant, workspace, tokenScope.project))?.has(
          GrantAccess.read
        ) === true
      )
    return (
      held.has(GrantAccess.read) || (await this.#hasProjectGrant(tx, principal, tenant, workspace))
    )
  }

  /**
   * Visible project facts: the workspace exists, the project exists, the caller reads it, and a
   * deleted project is visible only to callers with the delete right.
   */
  async #visibleProject(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    project: unknown
  ): Promise<
    | { readonly ok: true; readonly fact: IProjectFact; readonly access: Set<GrantAccess> }
    | { readonly ok: false; readonly code: IPartCatalogErrorCode }
  > {
    if (!isId(scope.tenant) || !isId(scope.workspace) || !isId(project))
      return { ok: false, code: Code.scopeNotFound }
    if (!insideTokenScope(tokenScopeOf(principal), scope.workspace, project))
      return { ok: false, code: Code.scopeNotFound }
    if ((await this.#workspaces.get(tx, scope.tenant, scope.workspace)) === undefined)
      return { ok: false, code: Code.scopeNotFound }
    /** Project fact. */
    const fact = await this.#facts.get(tx, scope.tenant, scope.workspace, project)
    if (fact === undefined) return { ok: false, code: Code.scopeNotFound }
    /** Access on the project. */
    const access = await this.effectiveAccess(tx, principal, scope.tenant, scope.workspace, project)
    if (access === undefined || !access.has(GrantAccess.read))
      return { ok: false, code: Code.scopeNotFound }
    if (fact.state === 'deleted' && !this.#deleteRight(principal, fact, access))
      return { ok: false, code: Code.scopeNotFound }
    return { ok: true, fact, access }
  }

  /** Delete right: the creator who still reads it, the workspace admin, a tenant owner or admin. */
  #deleteRight(
    principal: IResolvedPrincipal,
    fact: IProjectFact,
    access: Set<GrantAccess>
  ): boolean {
    if (principal.sort !== 'user' || principal.personalToken !== undefined) return false
    return (
      access.has(GrantAccess.admin) ||
      (fact.createdBy === principal.id && access.has(GrantAccess.read))
    )
  }

  /** Project requirement; `admin` means admin of the project's workspace. */
  async #project(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    project: unknown,
    access: GrantAccess
  ): Promise<IPermissionResult> {
    /** Visibility. */
    const visible = await this.#visibleProject(tx, principal, scope, project)
    if (!visible.ok) return no(visible.code)
    return visible.access.has(access) ? OK : no(Code.authForbidden)
  }

  /** Release requirement: `dev` needs write, `staging` and `prod` need publish; others go to schema. */
  async #release(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<IPermissionResult> {
    /** Visibility. */
    const visible = await this.#visibleProject(tx, principal, scope, input.project)
    if (!visible.ok) return no(visible.code)
    // `release.promote` names its target environment `to`; the other release commands name `env`.
    /** Target environment. */
    const env = input.env ?? input.to
    if (env === 'dev') return visible.access.has(GrantAccess.write) ? OK : no(Code.authForbidden)
    if (env === 'staging' || env === 'prod')
      return visible.access.has(GrantAccess.publish) ? OK : no(Code.authForbidden)
    return OK
  }

  /** Material requirement by the material's scope (project, workspace or tenant). */
  async #material(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>,
    access: GrantAccess
  ): Promise<IPermissionResult> {
    /** Target. */
    const target = materialTarget(input)
    if (target.level === 'project') return this.#project(tx, principal, scope, target.id, access)
    if (input.project !== undefined) {
      /** Project visibility when a project filter accompanies a shared material root. */
      const projectAllowed = await this.#project(tx, principal, scope, input.project, access)
      if (!projectAllowed.ok) return projectAllowed
    }
    if (target.level === 'tenant') {
      if (target.id !== undefined && target.id !== scope.tenant) return no(Code.scopeNotFound)
      /** Route workspace must exist and be visible before checking tenant-level material access. */
      const workspaceAllowed = await this.#workspace(tx, principal, scope, GrantAccess.read)
      if (!workspaceAllowed.ok) return workspaceAllowed
      return this.#tenant(
        tx,
        principal,
        scope,
        access === GrantAccess.read ? TenantRole.member : TenantRole.admin
      )
    }
    if (target.id !== undefined && target.id !== scope.workspace) return no(Code.scopeNotFound)
    return this.#workspace(tx, principal, scope, access)
  }

  /** Version target: material revisions need material write; project versions need project write. */
  async #versionTarget(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    input: Readonly<Record<string, unknown>>
  ): Promise<IPermissionResult> {
    /** Parsed reference; unparsable references are left to input validation. */
    const ref = typeof input.ref === 'string' ? parseVersionRef(input.ref) : undefined
    if (ref === undefined) return OK
    if (ref.type === 'revision')
      return this.#material(tx, principal, scope, { id: ref.materialId }, GrantAccess.write)
    if (!isId(input.project)) return no(Code.commandInputInvalid)
    return this.#project(tx, principal, scope, input.project, GrantAccess.write)
  }

  /** Delete right on a project; visibility here ignores the delete mark. */
  async #projectDelete(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    scope: ICommandScope,
    project: unknown
  ): Promise<IPermissionResult> {
    if (!isId(scope.tenant) || !isId(scope.workspace) || !isId(project))
      return no(Code.scopeNotFound)
    if ((await this.#workspaces.get(tx, scope.tenant, scope.workspace)) === undefined)
      return no(Code.scopeNotFound)
    /** Fact. */
    const fact = await this.#facts.get(tx, scope.tenant, scope.workspace, project)
    if (fact === undefined) return no(Code.scopeNotFound)
    /** Access by membership and grants only. */
    const access = await this.effectiveAccess(tx, principal, scope.tenant, scope.workspace, project)
    if (access === undefined || !access.has(GrantAccess.read)) return no(Code.scopeNotFound)
    return this.#deleteRight(principal, fact, access) ? OK : no(Code.authForbidden)
  }

  /** Permission flags of one workspace row (`can`), from the same rules. */
  async workspaceCan(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string
  ): Promise<{ readonly read: boolean; readonly write: boolean; readonly admin: boolean }> {
    /** Token narrowing scope, if any. */
    const tokenScope = tokenScopeOf(principal)
    /** Effective access on the workspace. */
    const access = await this.effectiveAccess(tx, principal, tenant, workspace)
    if (
      access === undefined ||
      !(await this.#workspaceVisible(tx, principal, tenant, workspace, access))
    )
      return { read: false, write: false, admin: false }
    if (
      principal.personalToken?.access === 'read' ||
      principal.session?.record.app === SessionApp.editor ||
      tokenScope?.project !== undefined
    )
      return { read: true, write: false, admin: false }
    /** Workspace admin right for org admin writes (console user sessions only). */
    const admin =
      principal.sort === 'user' &&
      principal.personalToken === undefined &&
      access.has(GrantAccess.admin)
    return { read: true, write: access.has(GrantAccess.write), admin }
  }

  /** Permission flags of one project row (`can`), from the same rules. */
  async projectCan(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    fact: IProjectFact
  ): Promise<{
    write: boolean
    publish: boolean
    admin: boolean
    archive: boolean
    delete: boolean
  }> {
    if (
      principal.personalToken?.access === 'read' ||
      !insideTokenScope(tokenScopeOf(principal), workspace, fact.id)
    )
      return { write: false, publish: false, admin: false, archive: false, delete: false }
    /** Access. */
    const access =
      (await this.effectiveAccess(tx, principal, tenant, workspace, fact.id)) ??
      new Set<GrantAccess>()
    /** Workspace admin right for org admin and archive writes (console user sessions only). */
    const admin =
      principal.sort === 'user' &&
      principal.personalToken === undefined &&
      principal.session?.record.app !== SessionApp.editor &&
      access.has(GrantAccess.admin)
    return {
      write: access.has(GrantAccess.write),
      publish: access.has(GrantAccess.publish),
      admin,
      archive: admin,
      delete: this.#deleteRight(principal, fact, access)
    }
  }

  /**
   * Projects of a workspace the caller sees, with `can`: callers reading the workspace page through
   * `IProjectFacts.list`; callers holding only project grants page through their grants in store
   * order. Deleted projects appear only with `deleted: true` and only for callers with the delete
   * right. Linear in the page or in the caller's grants.
   */
  async listVisibleProjects(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    options: { readonly deleted: boolean; readonly cursor?: string; readonly limit: number }
  ): Promise<{
    readonly items: readonly {
      readonly fact: IProjectFact
      readonly can: Awaited<ReturnType<PermissionChecker['projectCan']>>
    }[]
    readonly cursor?: string
  }> {
    /** Workspace access. */
    const access = await this.effectiveAccess(tx, principal, tenant, workspace)
    if (access === undefined) return { items: [] }
    if (!access.has(GrantAccess.read))
      return this.#listGrantedProjects(tx, principal, tenant, workspace, options)
    /** Token scope for narrowing returned projects. */
    const tokenScope = tokenScopeOf(principal)
    // Short-circuit project-narrowed tokens to one O(1) lookup with no phantom cursor.
    if (tokenScope?.project !== undefined) {
      if (tokenScope.workspace !== workspace) return { items: [] }
      if (options.cursor !== undefined && tokenScope.project <= options.cursor) return { items: [] }
      /** Fact of the single narrowed project. */
      const fact = await this.#facts.get(tx, tenant, workspace, tokenScope.project)
      if (fact === undefined || (fact.state === 'deleted') !== options.deleted) return { items: [] }
      /** Capability flags on the narrowed project. */
      const can = await this.projectCan(tx, principal, tenant, workspace, fact)
      if (fact.state === 'deleted' && !can.delete) return { items: [] }
      return { items: [{ fact, can }] }
    }
    /** Filtered visible rows collected up to `limit + 1` for exact lookahead. */
    const matched: {
      fact: IProjectFact
      can: Awaited<ReturnType<PermissionChecker['projectCan']>>
    }[] = []
    /** Current facts-port cursor for advancing across filtered projects. */
    let after = options.cursor
    while (matched.length <= options.limit) {
      /** Page from the project facts port. */
      const page = await this.#facts.list(tx, tenant, workspace, {
        deleted: options.deleted,
        limit: options.limit,
        ...(after === undefined ? {} : { cursor: after })
      })
      for (const fact of page.items) {
        if (!insideTokenScope(tokenScope, workspace, fact.id)) continue
        if ((fact.state === 'deleted') !== options.deleted) continue
        /** Flags. */
        const can = await this.projectCan(tx, principal, tenant, workspace, fact)
        if (fact.state === 'deleted' && !can.delete) continue
        matched.push({ fact, can })
        if (matched.length > options.limit) break
      }
      if (page.cursor === undefined) break
      after = page.cursor
    }
    /** True when another visible project follows this page. */
    const hasMore = matched.length > options.limit
    /** Items belonging to this page. */
    const items = hasMore ? matched.slice(0, options.limit) : matched
    /** Next cursor from the last matched project, emitted only when more items follow. */
    const next = hasMore ? items.at(-1)?.fact.id : undefined
    return next === undefined ? { items } : { items, cursor: next }
  }

  /**
   * Paginated visible projects for callers holding only project grants in `workspace`. Scans
   * project grant keys in canonical store order with `limit + 1` lookahead so `limit`, `cursor`,
   * and exact-page termination match workspace-wide listing.
   */
  async #listGrantedProjects(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    options: { readonly deleted: boolean; readonly cursor?: string; readonly limit: number }
  ): Promise<{
    readonly items: readonly {
      readonly fact: IProjectFact
      readonly can: Awaited<ReturnType<PermissionChecker['projectCan']>>
    }[]
    readonly cursor?: string
  }> {
    /** Holder. */
    const holder = holderOf(principal)
    /** Prefix of project grants in the workspace. */
    const prefix = `${StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)}p/${encodeURIComponent(workspace)}/`
    /** Token scope for narrowing returned projects. */
    const tokenScope = tokenScopeOf(principal)
    /** Matched rows collected up to `limit + 1` to detect whether another page follows. */
    const matched: {
      readonly fact: IProjectFact
      readonly can: Awaited<ReturnType<PermissionChecker['projectCan']>>
    }[] = []
    /** Exclusive cursor key advancing across grant batches. */
    let after =
      options.cursor === undefined ? undefined : prefix + encodeURIComponent(options.cursor)
    while (matched.length <= options.limit) {
      /** Batch of grant keys starting after `after`. */
      const batch = await tx.scan(prefix, {
        ...(after === undefined ? {} : { after }),
        limit: options.limit + 1
      })
      if (batch.length === 0) break
      for (const entry of batch) {
        after = entry.key
        /** Decoded project id from the grant key. */
        const project = decodeURIComponent(entry.key.slice(prefix.length))
        if (!insideTokenScope(tokenScope, workspace, project)) continue
        /** Fact of the granted project. */
        const fact = await this.#facts.get(tx, tenant, workspace, project)
        if (fact === undefined || (fact.state === 'deleted') !== options.deleted) continue
        /** Flags on the project. */
        const can = await this.projectCan(tx, principal, tenant, workspace, fact)
        if (fact.state === 'deleted' && !can.delete) continue
        matched.push({ fact, can })
        if (matched.length > options.limit) break
      }
      if (batch.length < options.limit + 1) break
    }
    /** True when another visible project follows this page. */
    const hasMore = matched.length > options.limit
    /** Items belonging to this page. */
    const items = hasMore ? matched.slice(0, options.limit) : matched
    /** Last project id on this page, emitted as cursor only when more items follow. */
    const next = hasMore ? items.at(-1)?.fact.id : undefined
    return next === undefined ? { items } : { items, cursor: next }
  }

  /** Facts of the projects the caller holds grants on inside one workspace. */
  async #grantedFacts(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string
  ): Promise<IProjectFact[]> {
    /** Holder. */
    const holder = holderOf(principal)
    /** Prefix of project grants in the workspace. */
    const prefix = `${StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)}p/${encodeURIComponent(workspace)}/`
    /** Facts. */
    const facts: IProjectFact[] = []
    for (const entry of await tx.scan(prefix)) {
      /** Fact of the granted project. */
      const fact = await this.#facts.get(
        tx,
        tenant,
        workspace,
        decodeURIComponent(entry.key.slice(prefix.length))
      )
      if (fact !== undefined) facts.push(fact)
    }
    return facts
  }

  /**
   * Workspaces of a tenant the caller sees, in key order: tenant owners and admins see every
   * workspace record; others see workspaces they hold any grant in. Linear in workspaces or
   * grants.
   */
  async visibleWorkspaces(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string
  ): Promise<readonly string[]> {
    /** Standing. */
    const standing = await this.#tenantStanding(tx, principal, tenant)
    if (!standing.inside) return []
    /** Token narrowing scope, if present. */
    const tokenScope = tokenScopeOf(principal)
    /**
     * Candidate workspace ids: a narrowed token names exactly one workspace, tenant owners and
     * admins see every record (`undefined` = no filter), other callers see workspaces they hold a
     * grant in.
     */
    const candidates =
      tokenScope !== undefined
        ? new Set([tokenScope.workspace])
        : standing.admin
          ? undefined
          : await this.#grantedWorkspaces(tx, principal, tenant)
    /** Workspace record prefix. */
    const wsPrefix = StoreKey.tenant.workspacePrefix(tenant)
    /** Visible workspaces in canonical store order (linear in workspaces + grants). */
    const workspaces: string[] = []
    for (const entry of await tx.scan(wsPrefix)) {
      /** Decoded workspace id. */
      const workspace = decodeURIComponent(entry.key.slice(wsPrefix.length))
      if (candidates !== undefined && !candidates.has(workspace)) continue
      // A narrowed token has at most one candidate; it passes the same rule as a direct read.
      if (
        tokenScope !== undefined &&
        !(await this.#tokenSeesWorkspace(tx, principal, tenant, workspace))
      )
        continue
      workspaces.push(workspace)
    }
    return workspaces
  }

  /** True when a token-credentialed caller sees `workspace` under the shared visibility rule. */
  async #tokenSeesWorkspace(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string
  ): Promise<boolean> {
    /** Effective workspace access of the caller. */
    const held = await this.effectiveAccess(tx, principal, tenant, workspace)
    return (
      held !== undefined && (await this.#workspaceVisible(tx, principal, tenant, workspace, held))
    )
  }

  /** Workspaces the caller holds any workspace or project grant in. Linear in its grants. */
  async #grantedWorkspaces(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string
  ): Promise<Set<string>> {
    /** Holder. */
    const holder = holderOf(principal)
    /** Grant prefix. */
    const prefix = StoreKey.tenant.grantPrefix(tenant, holder.kind, holder.id)
    /** Granted workspace ids. */
    const granted = new Set<string>()
    for (const entry of await tx.scan(prefix))
      // Grant keys are `ws/<W>` or `p/<W>/<P>`; the second segment is the workspace.
      granted.add(decodeURIComponent(entry.key.slice(prefix.length).split('/')[1] as string))
    return granted
  }

  /**
   * Listing judgement: the requirement can be met in the scope (narrowed when given). Project
   * requirements count when met on the narrowed project, or on the workspace for any project.
   */
  async listable(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    requirement: ICommandRequirement,
    scope: ICommandScope,
    narrow?: { readonly workspace: string; readonly project?: string }
  ): Promise<boolean> {
    if (principal.session?.record.app === SessionApp.editor) {
      /** Editor allow list judgement for the listed command. */
      const editor = await this.#editorScope(
        tx,
        principal,
        requirement,
        narrow === undefined ? scope : { ...scope, workspace: narrow.workspace },
        narrow?.project === undefined ? {} : { project: narrow.project }
      )
      if (editor !== undefined) return editor.ok
    }
    /** Credential-only decision. */
    const credential = this.#credential(principal, requirement, scope)
    if (credential !== undefined) return credential.ok
    if (scope.level === 'service')
      return (await this.#requirement(tx, principal, requirement, scope, {})).ok
    if (scope.level === 'tenant' && narrow === undefined) {
      if (requirement.kind === 'authenticated')
        return (await this.#tenant(tx, principal, scope, TenantRole.member)).ok
      if (requirement.kind !== 'tenant') return false
      return (await this.#tenant(tx, principal, scope, requirement.role)).ok
    }
    /** Workspace of the judgement. */
    const workspace = narrow?.workspace ?? scope.workspace
    if (workspace === undefined || scope.tenant === undefined) return false
    /** Token narrowing scope, when present. */
    const tokenScope = tokenScopeOf(principal)
    if (!insideTokenScope(tokenScope, workspace, narrow?.project)) return false
    /** Scope of the judgement. */
    const at: ICommandScope = { ...scope, workspace }
    /** Effective narrowed project (explicit narrow or project-narrowed token). */
    const narrowedProject =
      narrow?.project ?? (tokenScope?.workspace === workspace ? tokenScope.project : undefined)
    if (narrowedProject !== undefined) {
      switch (requirement.kind) {
        case 'project':
        case 'material':
          return (await this.#project(tx, principal, at, narrowedProject, requirement.access)).ok
        case 'versionTarget':
          return (await this.#project(tx, principal, at, narrowedProject, GrantAccess.write)).ok
        case 'release': {
          /** Project visibility and access on the narrowed project. */
          const visible = await this.#visibleProject(tx, principal, at, narrowedProject)
          return (
            visible.ok &&
            (visible.access.has(GrantAccess.write) || visible.access.has(GrantAccess.publish))
          )
        }
        case 'projectDelete':
          return (await this.#projectDelete(tx, principal, at, narrowedProject)).ok
        default:
          break
      }
    }
    if (!isId(scope.tenant) || !isId(workspace)) return false
    if ((await this.#workspaces.get(tx, scope.tenant, workspace)) === undefined) return false
    /** Workspace access. */
    const access = await this.effectiveAccess(tx, principal, scope.tenant, workspace)
    if (access === undefined) return false
    switch (requirement.kind) {
      case 'workspace':
        return (await this.#workspace(tx, principal, at, requirement.access)).ok
      case 'project':
      case 'material':
        return (
          access.has(requirement.access) ||
          (await this.#hasProjectGrantAccess(tx, principal, scope.tenant, workspace, [
            requirement.access
          ]))
        )
      case 'release':
        return (
          access.has(GrantAccess.write) ||
          access.has(GrantAccess.publish) ||
          (await this.#hasProjectGrantAccess(tx, principal, scope.tenant, workspace, [
            GrantAccess.write,
            GrantAccess.publish
          ]))
        )
      case 'versionTarget':
        return (
          access.has(GrantAccess.write) ||
          (await this.#hasProjectGrantAccess(tx, principal, scope.tenant, workspace, [
            GrantAccess.write
          ]))
        )
      case 'projectDelete':
        return this.#hasAnyDeleteRight(tx, principal, scope.tenant, workspace, access)
      case 'tenant':
        return (await this.#tenant(tx, principal, at, requirement.role)).ok
      case 'authenticated':
        return this.#workspaceVisible(tx, principal, scope.tenant, workspace, access)
      default:
        return false
    }
  }

  /** Editor access level of a user on a project: `write` when it may write, else `read`. */
  async editorAccess(
    tx: ICatalogKv,
    principal: IResolvedPrincipal,
    tenant: string,
    workspace: string,
    project: string
  ): Promise<'read' | 'write' | undefined> {
    /** Access. */
    const access = await this.effectiveAccess(tx, principal, tenant, workspace, project)
    if (access === undefined || !access.has(GrantAccess.read)) return undefined
    return access.has(GrantAccess.write) ? 'write' : 'read'
  }
}
