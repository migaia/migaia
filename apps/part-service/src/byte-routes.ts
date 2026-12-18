import { isPlatformId, type AuditAction, type IAuditTarget } from '@migaia/part-contract'
import { renderMonorepoRoot } from './monorepo-root.ts'
import { workspaceMonorepoOf } from './toolchain-input.ts'
import type { AuditTrail, IAuditFilter } from './audit.ts'
import { DeliveryBuildService } from './build/index.ts'
import { renderPublishedAppHtml } from './build/app-html.ts'
import { GovernanceRoutes } from './byte-routes-governance.ts'
import {
  inputIssue,
  jsonResponse,
  ok,
  parseBuildBody,
  parseCopyBody,
  parseEnvName,
  parsePresetBody,
  parsePresetEdit,
  parseSinceParam,
  parseTreePushBody,
  readJsonObject,
  refOf,
  unwrapCommandPayload,
  type IParsedBuildBody,
  type IParsedTreePush
} from './byte-routes-helpers.ts'
import type { IByteContext, IByteHandlers } from './command-http.ts'
import type { IPermissionGate } from './commands/engine.ts'
import { copyProject } from './copy.ts'
import { DevSessionService } from './dev-sessions.ts'
import { CatalogFailure, Code } from './failure.ts'
import { GovernanceService } from './governance.ts'
import { authorOf } from './history-index.ts'
import { IntegrationsService } from './integrations-service.ts'
import { LibraryService } from './libraries.ts'
import { LinkCodeService } from './link-code.ts'
import { MaterialCenterService } from './material-center.ts'
import { feedCursor, problemOf, viewingOf } from '@migaia/part-host'
import { AgentPresenceService, focusOf } from './agent-presence.ts'
import { ProjectMcpService } from './project-mcp.ts'
import { PolicyRoutes } from './policy/routes.ts'
import { PresetService, type IPresetScope } from './presets/index.ts'
import { PLUGIN_CHOICE_GROUPS } from './presets/plugin-choices.ts'
import { factOf, prefixOf, type IProjectRef } from './project-core.ts'
import { checkDemoPrivacyScope } from './identity/demo-access.ts'
import { ProjectMapService } from './project-map.ts'
import {
  ProjectTreeStore,
  type ITreePushResult,
  type ITreeRevisionDelta
} from './project-tree/index.ts'
import type { IProjectRecord } from './records.ts'
import type { ScopeQueue } from './scope-queue.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import { ByteHeader, StoreKey, TREE_PUSH_BUDGET_PREFIX, type IEnvironment } from './text.ts'
import type { WriteLimiter } from './tokens.ts'
import { LIMITS } from './service-rules.ts'

/** Collaborators of the project byte routes. */
export type IProjectBytesOptions = {
  readonly store: CatalogStore
  readonly audit: AuditTrail
  readonly queue: ScopeQueue
  readonly limiter: WriteLimiter
  readonly gate: IPermissionGate
  readonly clock: () => number
  /** Configured console/editor origins returned during CLI link-code redemption. */
  readonly origins?: { readonly console: string; readonly editor?: string }
  /** Service log for reporting best-effort failure-audit errors. */
  readonly log?: (message: string, fields: Readonly<Record<string, unknown>>) => void
}

/**
 * Revisions `GET …/tree/changes` lists: enough for a person to find and undo a recent agent change;
 * older history is in the audit trail.
 */
const CHANGES_WINDOW = LIMITS.history.changesShown

/**
 * Handlers of the project delivery and preset HTTP routes: project tree sync, atomic copy, isolated
 * builds, environment delivery pointers, libraries, and versioned presets.
 */
export class ProjectBytes {
  /** Collaborators. */
  readonly #options: IProjectBytesOptions
  /** Shared source tree store. */
  readonly #tree = new ProjectTreeStore()
  /** Isolated build and environment delivery service. */
  readonly #delivery: DeliveryBuildService
  /** Versioned preset service. */
  readonly #presets: PresetService
  /** Scoped material library service. */
  readonly #libraries: LibraryService
  /** Content-hash cached server-side project map builder. */
  readonly #maps = new ProjectMapService()
  /** Platform & project Integration Registry service. */
  readonly #integrations = new IntegrationsService()
  /** Unified 28-kind Material Management Center service. */
  readonly #materialCenter = new MaterialCenterService()
  /** Read-only MCP endpoint of hosted projects. */
  readonly #mcp = new ProjectMcpService()
  /** Focus and agent activity of hosted projects, shared by the MCP and the editor routes. */
  readonly #presence = new AgentPresenceService()
  /** Persisted four-tier governance asset service. */
  readonly #governance = new GovernanceService()
  /** Short-lived single-use CLI link authorization code service. */
  readonly #linkCodes = new LinkCodeService()
  /** Per-project, per-user local dev-server session registry. */
  readonly #devSessions = new DevSessionService()
  /** Governance, scaffold, and CLI link-code route handlers. */
  readonly #govRoutes: GovernanceRoutes
  /** Policy options and release approval handlers. */
  readonly #approvalRoutes: PolicyRoutes

  /** Binds the collaborators. */
  constructor(options: IProjectBytesOptions) {
    this.#options = options
    this.#delivery = new DeliveryBuildService(options.store)
    this.#presets = new PresetService(options.store)
    this.#libraries = new LibraryService(options.store)
    this.#govRoutes = new GovernanceRoutes({
      store: options.store,
      queue: options.queue,
      gate: options.gate,
      clock: options.clock,
      ...(options.origins !== undefined ? { origins: options.origins } : {}),
      tree: this.#tree,
      governance: this.#governance,
      linkCodes: this.#linkCodes,
      devSessions: this.#devSessions,
      admitWrite: (context) => this.#admitWrite(context),
      assertProjectActive: (kv, prefix) => this.#assertProjectActive(kv, prefix),
      recordAudit: (ref, context, command, action, targets) =>
        this.#recordDeliveryAudit(ref, context, command, action, targets)
    })
    this.#approvalRoutes = new PolicyRoutes({
      store: options.store,
      queue: options.queue,
      gate: options.gate,
      admitWrite: (context) => this.#admitWrite(context),
      assertProjectActive: (kv, prefix) => this.#assertProjectActive(kv, prefix),
      recordAudit: (ref, context, command, targets) =>
        this.#recordDeliveryAudit(ref, context, command, 'command', targets)
    })
  }

  /** Handlers by route id. */
  handlers(): IByteHandlers {
    return {
      treeRead: (c) => this.#treeRead(c),
      treeBlobRead: (c) => this.#treeBlobRead(c),
      treePush: (c) => this.#treePush(c),
      projectMap: (c) => this.#projectMap(c),
      projectMapNode: (c) => this.#projectMapNode(c),
      platformIntegrationsList: (c) => this.#platformIntegrationsList(c),
      platformIntegrationUpdate: (c) => this.#platformIntegrationUpdate(c),
      projectIntegrationsList: (c) => this.#projectIntegrationsList(c),
      projectIntegrationMutate: (c) => this.#projectIntegrationMutate(c),
      materialCenterList: (c) => this.#materialCenterList(c),
      materialCenterDetail: (c) => this.#materialCenterDetail(c),
      projectMcp: (c) => this.#projectMcp(c),
      agentFocusRead: (c) => this.#agentFocusRead(c),
      agentFocusSet: (c) => this.#agentFocusSet(c),
      agentActivityRead: (c) => this.#agentActivityRead(c),
      treeChanges: (c) => this.#treeChanges(c),
      treeUndo: (c) => this.#treeUndo(c),
      agentViewingSet: (c) => this.#agentViewingSet(c),
      previewProblemReport: (c) => this.#previewProblemReport(c),
      previewProblemsRead: (c) => this.#previewProblemsRead(c),
      projectCopy: (c) => this.#projectCopy(c),
      buildsList: (c) => this.#buildsList(c),
      buildCreate: (c) => this.#buildCreate(c),
      buildEnqueueCmd: (c) => this.#buildEnqueueCmd(c),
      envPublish: (c) => this.#envPublish(c),
      envPutPublish: (c) => this.#envPutPublish(c),
      envPromote: (c) => this.#envPromote(c),
      envRollback: (c) => this.#envRollback(c),
      envArtifactRead: (c) => this.#envArtifactRead(c),
      envSiteRead: (c) => this.#envSiteRead(c),
      envSiteAssetRead: (c) => this.#envSiteRead(c),
      libraryCreate: (c) => this.#libraryCreate(c),
      libraryRead: (c) => this.#libraryRead(c),
      presetList: (c) => this.#presetList(c, false),
      presetCreate: (c) => this.#presetCreate(c, false),
      presetListCmd: (c) => this.#presetList(c, true),
      presetCreateCmd: (c) => this.#presetCreate(c, true),
      presetPluginsCmd: (c) => this.#presetPlugins(c),
      presetUpdateCmd: (c) => this.#presetUpdate(c),
      workspacePresetList: (c) => this.#presetList(c, false),
      workspaceMonorepoRead: (c) => this.#monorepoRead(c),
      workspacePresetCreate: (c) => this.#presetCreate(c, false),
      workspacePresetListCmd: (c) => this.#presetList(c, true),
      workspacePresetCreateCmd: (c) => this.#presetCreate(c, true),
      workspacePresetUpdateCmd: (c) => this.#presetUpdate(c),
      deliveryListBuildsCmd: (c) => this.#deliveryListBuildsCmd(c),
      deliveryRequestApprovalCmd: (c) => this.#approvalRoutes.request(c),
      deliveryDecideApprovalCmd: (c) => this.#approvalRoutes.decide(c),
      policyOptionsCmd: (c) => this.#approvalRoutes.options(c),
      auditListTenantCmd: (c) => this.#auditListTenantCmd(c),
      governanceListCmd: (c) => this.#govRoutes.list(c),
      governanceUpsertCmd: (c) => this.#govRoutes.upsert(c),
      governanceShipCmd: (c) => this.#govRoutes.ship(c),
      governanceDeleteCmd: (c) => this.#govRoutes.remove(c),
      governanceSyncCmd: (c) => this.#govRoutes.sync(c),
      governanceOrgSummaryCmd: (c) => this.#govRoutes.orgSummary(c),
      governanceInspectSourceCmd: (c) => this.#govRoutes.inspectSource(c),
      projectApplyScaffoldCmd: (c) => this.#govRoutes.applyScaffold(c),
      linkMintCodeCmd: (c) => this.#govRoutes.mintLinkCode(c),
      linkRedeem: (c) => this.#govRoutes.redeemLinkCode(c),
      devSessionRegister: (c) => this.#govRoutes.registerDevSession(c),
      devSessionList: (c) => this.#govRoutes.listDevSessions(c),
      devSessionRemove: (c) => this.#govRoutes.removeDevSession(c)
    }
  }

  /** Enforces the per-credential write rate limit for mutating delivery routes. */
  #admitWrite(context: IByteContext): void {
    if (
      context.principal.credentialHash !== undefined &&
      !this.#options.limiter.admit(
        context.principal.credentialHash,
        LIMITS.rate.writes,
        this.#options.clock()
      )
    )
      throw new CatalogFailure(Code.rateLimited)
  }

  /** Enforces the per-credential tree push budget, counted apart from other writes. */
  #admitTreePush(context: IByteContext): void {
    /** Credential of the request; requests without one are not counted. */
    const credential = context.principal.credentialHash
    if (
      credential !== undefined &&
      !this.#options.limiter.admit(
        `${TREE_PUSH_BUDGET_PREFIX}${credential}`,
        LIMITS.rate.treePushes,
        this.#options.clock()
      )
    )
      throw new CatalogFailure(Code.rateLimited)
  }

  /** Verifies that a project record exists and is active (not archived or deleted). */
  async #assertProjectActive(kv: ICatalogKv, prefix: string): Promise<IProjectRecord> {
    /** Stored project record. */
    const record = await kv.json<IProjectRecord>(StoreKey.p.record(prefix))
    if (record === undefined) throw new CatalogFailure(Code.scopeNotFound)
    if (factOf(record).state !== 'active') throw new CatalogFailure(Code.projectArchived)
    return record
  }

  /** `GET …/tree[?since=rev]`: lists project source tree entries or incremental delta. */
  async #treeRead(context: IByteContext): Promise<Response> {
    /** Optional base revision filter. */
    const since = parseSinceParam(context.request.url)
    /** Project prefix. */
    const prefix = prefixOf(refOf(context))
    /** Pull result from the tree store. */
    const result = await this.#tree.getTree(this.#options.store.kv, prefix, since)
    return jsonResponse(result)
  }

  /** `GET …/map`: returns the content-hash cached read-only project relationship map. */
  async #projectMap(context: IByteContext): Promise<Response> {
    /** Target project reference. */
    const ref = refOf(context)
    /** Project prefix. */
    const prefix = prefixOf(ref)
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    /** Cached or freshly built read-only relationship map with live delivery overlay. */
    const map = await this.#maps.readMap(this.#options.store.kv, ref)
    return jsonResponse(map)
  }

  /** `GET …/map/node?address=...`: returns full inspector details for one metadata node. */
  async #projectMapNode(context: IByteContext): Promise<Response> {
    /** Target project reference. */
    const ref = refOf(context)
    /** Project prefix. */
    const prefix = prefixOf(ref)
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    /** Requested canonical node address from query string. */
    const address = new URL(context.request.url).searchParams.get('address')?.trim() ?? ''
    if (address.length === 0) throw inputIssue('address', 'address query parameter is required')
    /** Per-node inspector payload. */
    const detail = await this.#maps.readNode(this.#options.store.kv, ref, address)
    return jsonResponse(detail)
  }

  /** `GET /platform/integrations`: lists platform-approved third-party integrations. */
  async #platformIntegrationsList(_context: IByteContext): Promise<Response> {
    return jsonResponse(await this.#integrations.listPlatform(this.#options.store.kv))
  }

  /** `PUT /platform/integrations/:id`: updates a platform integration entry (audited). */
  async #platformIntegrationUpdate(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    const id = context.params.id as string
    const body = await readJsonObject(context.request)
    const updated = await this.#integrations.updatePlatformIntegration(
      this.#options.store,
      id,
      {
        ...(typeof body.packages === 'object' && body.packages !== null
          ? { packages: body.packages as Readonly<Record<string, string>> }
          : {}),
        ...(body.status === 'approved' || body.status === 'deprecated' || body.status === 'blocked'
          ? { status: body.status }
          : {}),
        ...(body.allowedTenants === '*' || Array.isArray(body.allowedTenants)
          ? { allowedTenants: body.allowedTenants as readonly string[] | '*' }
          : {}),
        ...(typeof body.releaseNotes === 'string' ? { releaseNotes: body.releaseNotes } : {})
      },
      context.principal.actor,
      context.now()
    )
    return ok({ integration: updated })
  }

  /** `GET …/integrations`: lists project integrations, derived `package.json`, and upgrade offers. */
  async #projectIntegrationsList(context: IByteContext): Promise<Response> {
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    return jsonResponse(
      await this.#integrations.listProjectIntegrations(this.#options.store.kv, ref)
    )
  }

  /** `POST …/integrations`: enables, disables (refused if referenced), configures, or upgrades. */
  async #projectIntegrationMutate(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    const body = await readJsonObject(context.request)
    const action = body.action
    if (
      action !== 'enable' &&
      action !== 'disable' &&
      action !== 'configure' &&
      action !== 'upgrade' &&
      action !== 'undoUpgrade'
    ) {
      throw inputIssue('action', 'invalid integration action')
    }
    if (typeof body.integration !== 'string' || body.integration.length === 0) {
      throw inputIssue('integration', 'integration id is required')
    }
    const result = await this.#integrations.mutateProjectIntegration(
      this.#options.store,
      ref,
      {
        action,
        integration: body.integration,
        ...(typeof body.options === 'object' && body.options !== null
          ? { options: body.options as Readonly<Record<string, unknown>> }
          : {})
      },
      context.principal.actor,
      context.now()
    )
    return ok(result)
  }

  /** `GET …/material-center`: lists all 25 metadata taxonomy kinds and project/scoped materials. */
  async #materialCenterList(context: IByteContext): Promise<Response> {
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    const url = new URL(context.request.url)
    return jsonResponse(
      await this.#materialCenter.list(this.#options.store.kv, ref, {
        kind: url.searchParams.get('kind') ?? undefined,
        scope: url.searchParams.get('scope') ?? undefined,
        q: url.searchParams.get('q') ?? undefined
      })
    )
  }

  /** `GET …/material-center/detail?address=...`: returns unit detail, source, contract & map links. */
  async #materialCenterDetail(context: IByteContext): Promise<Response> {
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    const address = new URL(context.request.url).searchParams.get('address')?.trim() ?? ''
    if (address.length === 0) throw inputIssue('address', 'address query parameter is required')
    return jsonResponse(
      await this.#materialCenter.detail(this.#options.store.kv, this.#maps, ref, address)
    )
  }

  /** `POST …/mcp`: answers one MCP JSON-RPC message read-only against the project tree. */
  async #projectMcp(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    return this.#mcp.handle(this.#options.store.kv, ref, context.request, {
      channel: this.#presence.channel(ref),
      canWrite: () => this.#canPushTree(context, ref),
      commit: (base, changes, deletes) => {
        this.#admitTreePush(context)
        return this.#commitTree(context, ref, { base, changes, deletes })
      }
    })
  }

  /**
   * `GET …/agent/focus`: the focus a person pointed the project's agent at, or null, and the MCP
   * address an agent connects to, on the origin this request reached.
   */
  async #agentFocusRead(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    /** Address of this request. */
    const url = new URL(context.request.url)
    const endpoint = `${url.origin}${url.pathname.replace(/agent\/focus$/, 'mcp')}`
    return jsonResponse({ focus: this.#presence.focus(ref), endpoint })
  }

  /**
   * `POST …/agent/focus`: points the project's agent at `address` (and every address in
   * `addresses`, with an optional `note`); a body without `address` clears the focus.
   */
  async #agentFocusSet(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    this.#presence.setFocus(
      ref,
      focusOf(await readJsonObject(context.request), this.#options.clock())
    )
    return jsonResponse({ ok: true, focus: this.#presence.focus(ref) })
  }

  /** `GET …/agent/activity?after=<cursor>`: the agent's MCP calls after the cursor. */
  async #agentActivityRead(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    /** Cursor the caller last read; 0 for all held calls. */
    const after = Number(new URL(context.request.url).searchParams.get('after') ?? 0)
    return jsonResponse(this.#presence.activity(ref, Number.isFinite(after) ? after : 0))
  }

  /** `POST …/agent/viewing`: records the page and selection a person views, for the agent. */
  async #agentViewingSet(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    this.#presence.setViewing(
      ref,
      viewingOf(await readJsonObject(context.request), this.#options.clock())
    )
    return jsonResponse({ ok: true })
  }

  /** `POST …/preview/problem`: records one problem the project's preview reported. */
  async #previewProblemReport(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    this.#presence.recordProblem(
      ref,
      problemOf(await readJsonObject(context.request), this.#options.clock())
    )
    return jsonResponse({ ok: true })
  }

  /** `GET …/preview/problems?after=<cursor>`: problems the preview reported after the cursor. */
  async #previewProblemsRead(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    await this.#assertProjectActive(this.#options.store.kv, prefixOf(ref))
    return jsonResponse(
      this.#presence.problems(
        ref,
        feedCursor(new URL(context.request.url).searchParams.get('after'))
      )
    )
  }

  /**
   * True when the caller of `context` may push the tree of `ref`: the project write permission the
   * `treePush` route requires (its credential kinds are the readers of the MCP route).
   */
  async #canPushTree(context: IByteContext, ref: IProjectRef): Promise<boolean> {
    /** Permission result. */
    const allowed = await this.#options.gate.check(
      this.#options.store.kv,
      context.principal,
      { kind: 'project', access: 'write' },
      { level: 'workspace', tenant: ref.tenant, workspace: ref.workspace, command: 'treePush' },
      { project: ref.project }
    )
    return allowed.ok
  }

  /** `GET …/tree/blobs/:hash`: reads one content-addressed blob from the project tree. */
  async #treeBlobRead(context: IByteContext): Promise<Response> {
    /** Project prefix and blob hash. */
    const prefix = prefixOf(refOf(context))
    const hash = context.params.hash as string
    if (!/^[0-9a-f]{64}$/.test(hash)) throw new CatalogFailure(Code.requestInvalid)
    /** Stored blob bytes. */
    const bytes = await this.#tree.readBlob(this.#options.store.kv, prefix, hash)
    if (bytes === null) throw new CatalogFailure(Code.requestInvalid)
    return new Response(bytes, {
      headers: {
        'content-type': 'application/octet-stream',
        'cache-control': ByteHeader.privateImmutable,
        'x-content-type-options': ByteHeader.nosniff
      }
    })
  }

  /** `PUT …/tree`: optimistic source tree push with `409 PROJECT_REVISION_CONFLICT` and audit. */
  async #treePush(context: IByteContext): Promise<Response> {
    this.#admitTreePush(context)
    /** Validated push payload. */
    const parsed = parseTreePushBody(await readJsonObject(context.request))
    return ok(await this.#commitTree(context, refOf(context), parsed))
  }

  /**
   * Commits `parsed` to the tree of `ref` in the project queue: one transaction with the active
   * check, the tenant library permission, the revision check and the audit entry. Shared by tree
   * pushes and MCP write tools; the caller has already admitted the push budget.
   */
  #commitTree(
    context: IByteContext,
    ref: IProjectRef,
    parsed: IParsedTreePush
  ): Promise<{
    readonly rev: number
    readonly changed: readonly string[]
    readonly deleted: readonly string[]
  }> {
    /** Key prefix of the project. */
    const prefix = prefixOf(ref)
    return this.#options.queue.run([prefix], () => this.#putTreeInTx(context, ref, prefix, parsed))
  }

  /** Runs project-active check, tenant-library permission check, `putTree`, and audit in one tx. */
  #putTreeInTx(
    context: IByteContext,
    ref: IProjectRef,
    prefix: string,
    parsed: IParsedTreePush
  ): Promise<ITreePushResult> {
    return this.#options.store.transaction((tx) =>
      this.#writeTree(tx, context, ref, prefix, parsed)
    )
  }

  /**
   * Inside transaction `tx`: checks the project is active and, for a tenant library, the tenant
   * permission; commits `parsed` (an undo when it names `undoOf`) with its author kind; audits it.
   */
  async #writeTree(
    tx: ICatalogKv,
    context: IByteContext,
    ref: IProjectRef,
    prefix: string,
    parsed: IParsedTreePush & { readonly undoOf?: number }
  ): Promise<ITreePushResult> {
    {
      /** Active target project or library record. */
      const record = await this.#assertProjectActive(tx, prefix)
      if (record.kind === 'library' && record.libraryScope === 'tenant') {
        /** Tenant-level permission check required to mutate a tenant material library. */
        const allowed = await this.#options.gate.check(
          tx,
          context.principal,
          { kind: 'tenant', role: 'admin' },
          { level: 'tenant', tenant: ref.tenant, command: 'treePush' },
          {}
        )
        if (!allowed.ok) throw new CatalogFailure(allowed.code)
      }
      /** Timestamp shared by tree delta and audit entry. */
      const now = context.now()
      /** Resolved author identity for the revision and the audit trail. */
      const author = authorOf(context.principal)
      /** Committed push result. */
      const result = await this.#tree.putTree(tx, prefix, {
        base: parsed.base,
        changes: parsed.changes,
        deletes: parsed.deletes,
        actor: context.principal.actor,
        now,
        authorKind: author.kind,
        ...(parsed.undoOf === undefined ? {} : { undoOf: parsed.undoOf })
      })
      /** Audited file targets recorded without source contents. */
      const targets: IAuditTarget[] = []
      for (const path of result.changed) targets.push({ module: path })
      for (const path of result.deleted) targets.push({ module: path })
      await this.#options.audit.append(tx, ref, {
        at: now,
        principal: author.id,
        actor: context.principal.actor,
        authorKind: author.kind,
        command: parsed.undoOf === undefined ? 'tree.push' : 'tree.undo',
        action: 'upload',
        targets,
        outcome: 'ok',
        ...(context.principal.credential === undefined
          ? {}
          : { credential: context.principal.credential })
      })
      return result
    }
  }

  /**
   * `GET …/tree/changes`: the latest revisions, newest first, each with its author kind and whether
   * undo still applies (it kept its prior content and no later revision touched its files).
   */
  async #treeChanges(context: IByteContext): Promise<Response> {
    /** Project prefix. */
    const prefix = prefixOf(refOf(context))
    /** Latest revisions, oldest first. */
    const deltas = await this.#tree.recentRevisions(this.#options.store.kv, prefix, CHANGES_WINDOW)
    /** Paths a newer listed revision touched. */
    const touchedLater = new Set<string>()
    /** Listed changes, newest first. */
    const items: Record<string, unknown>[] = []
    // Bounded by CHANGES_WINDOW (a rule of the `service-limits` unit).
    for (let index = deltas.length - 1; index >= 0; index -= 1) {
      /** Revision delta. */
      const delta = deltas[index] as ITreeRevisionDelta
      /** Paths the revision touched. */
      const paths = [...delta.changed, ...delta.deleted]
      items.push({
        rev: delta.rev,
        at: delta.at,
        actor: delta.actor,
        authorKind: delta.authorKind ?? null,
        changed: delta.changed,
        deleted: delta.deleted,
        undoable: delta.before !== undefined && !paths.some((path) => touchedLater.has(path)),
        ...(delta.undoOf === undefined ? {} : { undoOf: delta.undoOf })
      })
      for (const path of paths) touchedLater.add(path)
    }
    return jsonResponse({ items })
  }

  /**
   * `POST …/tree/undo` `{ rev }`: commits a revision giving back what revision `rev` changed. `409
   * PROJECT_REVISION_CONFLICT` when a later revision touched the same files.
   */
  async #treeUndo(context: IByteContext): Promise<Response> {
    this.#admitTreePush(context)
    /** Project reference. */
    const ref = refOf(context)
    /** Revision to undo. */
    const rev = (await readJsonObject(context.request)).rev
    if (typeof rev !== 'number' || !Number.isSafeInteger(rev) || rev < 1)
      throw inputIssue('rev', 'rev must be a positive integer')
    /** Key prefix of the project. */
    const prefix = prefixOf(ref)
    return ok(await this.#options.queue.run([prefix], () => this.#undoInTx(context, ref, rev)))
  }

  /** Undoes revision `rev` of `ref` in one transaction, so no revision lands in between. */
  #undoInTx(context: IByteContext, ref: IProjectRef, rev: number): Promise<ITreePushResult> {
    return this.#options.store.transaction((tx) => this.#undoTx(tx, context, ref, rev))
  }

  /** Inside `tx`: builds the push undoing `rev` and commits it like any tree push. */
  async #undoTx(
    tx: ICatalogKv,
    context: IByteContext,
    ref: IProjectRef,
    rev: number
  ): Promise<ITreePushResult> {
    /** Key prefix of the project. */
    const prefix = prefixOf(ref)
    return this.#writeTree(tx, context, ref, prefix, await this.#tree.undoPush(tx, prefix, rev))
  }

  /** `POST …/copy`: atomically copies a project into a writable target workspace. */
  async #projectCopy(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Source project reference. */
    const source = refOf(context)
    /** Validated destination project descriptor (accepts both flat and `{ input }` envelopes). */
    const target = parseCopyBody(
      unwrapCommandPayload(await readJsonObject(context.request)),
      source
    )
    /** Permission check on the destination workspace. */
    const targetAllowed = await this.#options.gate.check(
      this.#options.store.kv,
      context.principal,
      { kind: 'workspace', access: 'write' },
      {
        level: 'workspace',
        tenant: target.tenant,
        workspace: target.workspace,
        command: 'projectCopy'
      },
      {}
    )
    if (!targetAllowed.ok) throw new CatalogFailure(targetAllowed.code)
    /** Source and destination scope queue keys, deduplicated in fixed lexicographic order. */
    const srcPrefix = prefixOf(source)
    const dstPrefix = prefixOf({
      tenant: target.tenant,
      workspace: target.workspace,
      project: target.project
    })
    /** Ordered unique queue keys preventing self-deadlock and AB-BA lock inversion. */
    const queueKeys =
      srcPrefix === dstPrefix
        ? [srcPrefix]
        : srcPrefix < dstPrefix
          ? [srcPrefix, dstPrefix]
          : [dstPrefix, srcPrefix]
    /** Atomic copy outcome. */
    const copied = await this.#options.queue.run(queueKeys, () =>
      copyProject(this.#options.store, {
        source,
        target,
        actor: context.principal.actor,
        now: context.now()
      })
    )
    return ok(copied)
  }

  /** Canonical relative URL for a project's served environment app when published. */
  #envSiteUrl(ref: IProjectRef, env: string): string {
    return `/t/${encodeURIComponent(ref.tenant)}/w/${encodeURIComponent(ref.workspace)}/p/${encodeURIComponent(ref.project)}/envs/${encodeURIComponent(env)}`
  }

  /** `GET …/builds`: lists recorded builds and environment pointers for one project. */
  async #buildsList(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    return ok(await this.#buildsAnswer(context, ref))
  }

  /**
   * Builds of `ref`, where each environment points, and `gate`: what policies still ask before a
   * build may reach production, the approvals given or asked for, and whether the caller decides.
   */
  async #buildsAnswer(context: IByteContext, ref: IProjectRef) {
    /** Build records and current environment delivery state. */
    const [builds, envState, gate] = await Promise.all([
      this.#delivery.listBuilds(ref),
      this.#delivery.getEnvState(ref),
      this.#approvalRoutes.gateOf(context, ref)
    ])
    return {
      builds,
      envs: envState.pointers,
      publicRead: envState.publicRead,
      ...(envState.pointers.staging === undefined
        ? {}
        : { stagedUrl: this.#envSiteUrl(ref, 'staging') }),
      gate
    }
  }

  /** `POST /t/:t/w/:w/cmd/delivery.listBuilds`: console command alias listing project builds. */
  async #deliveryListBuildsCmd(context: IByteContext): Promise<Response> {
    /** Route tenant and workspace. */
    const tenant = context.params.tenant as string
    const workspace = context.params.workspace as string
    /** Workspace visibility check so outsiders receive `404 SCOPE_NOT_FOUND` first. */
    const wsAllowed = await this.#options.gate.check(
      this.#options.store.kv,
      context.principal,
      { kind: 'workspace', access: 'read' },
      { level: 'workspace', tenant, workspace },
      {}
    )
    if (!wsAllowed.ok) throw new CatalogFailure(wsAllowed.code)
    /** Unwrapped command payload. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    if (typeof payload.project !== 'string' || !isPlatformId(payload.project))
      throw inputIssue('project', 'project id is required')
    /** Project read permission check. */
    const projAllowed = await this.#options.gate.check(
      this.#options.store.kv,
      context.principal,
      { kind: 'project', access: 'read' },
      { level: 'workspace', tenant, workspace },
      { project: payload.project }
    )
    if (!projAllowed.ok) throw new CatalogFailure(projAllowed.code)
    /** Target project reference. */
    const ref: IProjectRef = { tenant, workspace, project: payload.project }
    /** Shared response payload returned both at top level and under `output`. */
    const data = await this.#buildsAnswer(context, ref)
    return ok({ output: data, ...data })
  }

  /**
   * `POST /t/:t/w/:w/cmd/build.enqueue`: enqueues a project build (usable from Editor `POST
   * /api/publish` and Console) and optionally publishes the succeeded build to `env`.
   */
  async #buildEnqueueCmd(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    const tenant = context.params.tenant as string
    const workspace = context.params.workspace as string
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    if (typeof payload.project !== 'string' || !isPlatformId(payload.project)) {
      throw inputIssue('project', 'project id is required')
    }
    const projAllowed = await this.#options.gate.check(
      this.#options.store.kv,
      context.principal,
      { kind: 'project', access: 'write' },
      { level: 'workspace', tenant, workspace, command: 'buildEnqueueCmd' },
      { project: payload.project }
    )
    if (!projAllowed.ok) throw new CatalogFailure(projAllowed.code)
    const ref: IProjectRef = { tenant, workspace, project: payload.project }
    const prefix = prefixOf(ref)
    const parsed = parseBuildBody(payload)
    const targetEnv =
      typeof payload.env === 'string' && payload.env.length > 0
        ? parseEnvName(payload.env, 'env')
        : undefined
    const build = await this.#options.queue.run([prefix], () =>
      this.#enqueueBuildQueued(ref, prefix, parsed, context.principal.actor, context.now())
    )
    await this.#recordDeliveryAudit(ref, context, 'delivery.build', 'command', [
      { module: build.id }
    ])
    let stagedUrl: string | undefined
    if (targetEnv !== undefined && build.status === 'succeeded') {
      await this.#options.queue.run([prefix], () =>
        this.#publishEnvQueued(
          ref,
          prefix,
          targetEnv,
          build.id,
          context.principal.actor,
          context.now()
        )
      )
      await this.#recordDeliveryAudit(ref, context, 'delivery.publish', 'publish', [
        { env: targetEnv }
      ])
      stagedUrl = this.#envSiteUrl(ref, targetEnv)
    }
    const data = {
      build,
      ...(stagedUrl !== undefined ? { stagedUrl, url: stagedUrl } : {})
    }
    return ok({ output: data, ...data })
  }

  /** Appends one delivery audit record for `ref` inside a short transaction. */
  async #recordDeliveryAudit(
    ref: IProjectRef,
    context: IByteContext,
    command: string,
    action: AuditAction,
    targets: readonly IAuditTarget[]
  ): Promise<void> {
    /** Resolved author identity for audit trail. */
    const author = authorOf(context.principal)
    await this.#options.store.transaction((tx) =>
      this.#options.audit.append(tx, ref, {
        at: context.now(),
        principal: author.id,
        actor: context.principal.actor,
        authorKind: author.kind,
        command,
        action,
        targets,
        outcome: 'ok',
        ...(context.principal.credential === undefined
          ? {}
          : { credential: context.principal.credential })
      })
    )
  }

  /** `POST /t/:t/cmd/audit.list`: tenant-scoped console command alias listing audit records. */
  async #auditListTenantCmd(context: IByteContext): Promise<Response> {
    /** Target tenant id from route params. */
    const tenant = context.params.tenant as string
    /** Unwrapped command payload carrying optional audit filters and pagination. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    /** Optional filter object built from valid string fields. */
    const filter: IAuditFilter = {
      ...(typeof payload.workspace === 'string' && payload.workspace.length > 0
        ? { workspace: payload.workspace }
        : {}),
      ...(typeof payload.project === 'string' && payload.project.length > 0
        ? { project: payload.project }
        : {}),
      ...(typeof payload.principal === 'string' && payload.principal.length > 0
        ? { principal: payload.principal }
        : {}),
      ...(typeof payload.source === 'string' && payload.source.length > 0
        ? { source: payload.source }
        : {}),
      ...(typeof payload.credential === 'string' && payload.credential.length > 0
        ? { credential: payload.credential }
        : {}),
      ...(typeof payload.command === 'string' && payload.command.length > 0
        ? { command: payload.command }
        : {}),
      ...(typeof payload.from === 'string' && payload.from.length > 0
        ? { from: payload.from }
        : {}),
      ...(typeof payload.to === 'string' && payload.to.length > 0 ? { to: payload.to } : {})
    }
    /** Requested page size clamped to `[1, 200]`. */
    const rawLimit =
      typeof payload.limit === 'number' && Number.isFinite(payload.limit) ? payload.limit : 50
    const limit = Math.max(1, Math.min(200, Math.floor(rawLimit)))
    /** Optional pagination cursor. */
    const cursor =
      typeof payload.cursor === 'string' && payload.cursor.length > 0 ? payload.cursor : undefined
    const demoPrivacy = await checkDemoPrivacyScope(
      this.#options.store.kv,
      tenant,
      context.principal.id
    )
    const effectiveFilter: IAuditFilter = demoPrivacy.isDemoRestricted
      ? {
          ...filter,
          allowedPrincipals: new Set([...demoPrivacy.ownerIds, context.principal.id])
        }
      : filter
    /** Paginated audit trail response filtered inside the query before LIMIT/cursor. */
    const page = await this.#options.audit.list(this.#options.store.kv, tenant, effectiveFilter, {
      limit,
      ...(cursor === undefined ? {} : { cursor })
    })
    return ok({ output: page, ...page })
  }

  /** `POST …/builds`: queues and executes one isolated project build. */
  async #buildCreate(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Project reference and prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Optional build parameters. */
    const parsed = parseBuildBody(await readJsonObject(context.request, true))
    /** Completed build record. */
    const build = await this.#options.queue.run([prefix], () =>
      this.#enqueueBuildQueued(ref, prefix, parsed, context.principal.actor, context.now())
    )
    await this.#recordDeliveryAudit(ref, context, 'delivery.build', 'command', [
      { module: build.id }
    ])
    return ok({ build })
  }

  /** Checks project active state then runs `DeliveryBuildService.enqueueBuild`. */
  async #enqueueBuildQueued(
    ref: IProjectRef,
    prefix: string,
    parsed: IParsedBuildBody,
    actor: string,
    now: string
  ) {
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    return this.#delivery.enqueueBuild(ref, {
      ...parsed,
      actor,
      now
    })
  }

  /** `POST …/env/:env/publish`: points an environment at a succeeded build id. */
  async #envPublish(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Validated environment name. */
    const env = parseEnvName(context.params.env, 'env')
    /** Request payload carrying `buildId`. */
    const body = await readJsonObject(context.request)
    if (typeof body.buildId !== 'string' || body.buildId.trim() === '')
      throw inputIssue('buildId', 'buildId is required')
    /** Project reference and prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Recorded environment delivery move. */
    const move = await this.#options.queue.run([prefix], () =>
      this.#publishEnvQueued(
        ref,
        prefix,
        env,
        body.buildId as string,
        context.principal.actor,
        context.now()
      )
    )
    await this.#recordDeliveryAudit(ref, context, 'delivery.publish', 'publish', [{ env }])
    return ok(move)
  }

  /** Checks project active state then publishes `buildId` to `env`. */
  async #publishEnvQueued(
    ref: IProjectRef,
    prefix: string,
    env: IEnvironment,
    buildId: string,
    actor: string,
    now: string
  ) {
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    return this.#delivery.publishToEnv(ref, env, buildId, actor, now)
  }

  /** `PUT …/env/:env`: builds and publishes one environment (`partom publish`). */
  async #envPutPublish(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Validated environment name. */
    const env = parseEnvName(context.params.env, 'env')
    /** Optional build parameters (`{ rev }`). */
    const parsed = parseBuildBody(await readJsonObject(context.request, true))
    /** Project reference and prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Recorded environment delivery move. */
    const move = await this.#options.queue.run([prefix], () =>
      this.#buildAndPublishQueued(ref, prefix, env, parsed, context.principal.actor, context.now())
    )
    await this.#recordDeliveryAudit(ref, context, 'delivery.publish', 'publish', [{ env }])
    return ok({ buildId: move.buildId, artifactHash: move.artifactHash, move })
  }

  /** Checks active state, runs an isolated build, and points `env` at it. */
  async #buildAndPublishQueued(
    ref: IProjectRef,
    prefix: string,
    env: IEnvironment,
    parsed: IParsedBuildBody,
    actor: string,
    now: string
  ) {
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    /** Succeeded build record. */
    const build = await this.#delivery.enqueueBuild(ref, { ...parsed, actor, now })
    return this.#delivery.publishToEnv(ref, env, build.id, actor, now)
  }

  /** `POST …/env/:env/promote`: promotes another environment's exact build to `:env`. */
  async #envPromote(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Target environment name. */
    const toEnv = parseEnvName(context.params.env, 'env')
    /** Request payload naming the source environment. */
    const body = await readJsonObject(context.request)
    /** Source environment name. */
    const fromEnv = parseEnvName(body.from, 'from')
    if (fromEnv === toEnv) throw inputIssue('from', 'source and target environments must differ')
    /** Project reference and prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Recorded promotion move. */
    const move = await this.#options.queue.run([prefix], () =>
      this.#promoteEnvQueued(ref, prefix, fromEnv, toEnv, context.principal.actor, context.now())
    )
    await this.#recordDeliveryAudit(ref, context, 'delivery.promote', 'promote', [{ env: toEnv }])
    return ok(move)
  }

  /** Checks project active state then promotes `fromEnv` to `toEnv`. */
  async #promoteEnvQueued(
    ref: IProjectRef,
    prefix: string,
    fromEnv: IEnvironment,
    toEnv: IEnvironment,
    actor: string,
    now: string
  ) {
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    return this.#delivery.promoteEnv(ref, fromEnv, toEnv, actor, now)
  }

  /** `POST …/env/:env/rollback`: rolls an environment pointer back to its previous build. */
  async #envRollback(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Target environment name. */
    const env = parseEnvName(context.params.env, 'env')
    await readJsonObject(context.request, true)
    /** Project reference and prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Recorded rollback move. */
    const move = await this.#options.queue.run([prefix], () =>
      this.#rollbackEnvQueued(ref, prefix, env, context.principal.actor, context.now())
    )
    await this.#recordDeliveryAudit(ref, context, 'delivery.rollback', 'rollback', [{ env }])
    return ok(move)
  }

  /** Checks project active state then rolls `env` back to its previous build. */
  async #rollbackEnvQueued(
    ref: IProjectRef,
    prefix: string,
    env: IEnvironment,
    actor: string,
    now: string
  ) {
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    return this.#delivery.rollbackEnv(ref, env, actor, now)
  }

  /** `GET …/env/:env/artifact`: serves the published static artifact (public-read or authorized). */
  async #envArtifactRead(context: IByteContext): Promise<Response> {
    /** Environment name. */
    const env = parseEnvName(context.params.env, 'env')
    /** Project reference and key prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Current environment delivery state. */
    const state = await this.#delivery.getEnvState(ref)
    if (state.publicRead[env] !== true) {
      if (context.principal.sort === 'none') throw new CatalogFailure(Code.authRequired)
      /** Project read permission check. */
      const allowed = await this.#options.gate.check(
        this.#options.store.kv,
        context.principal,
        { kind: 'project', access: 'read' },
        { level: 'workspace', tenant: ref.tenant, workspace: ref.workspace },
        { project: ref.project }
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
    } else {
      /** Active project record check so deleted projects never serve public artifacts. */
      const project = await this.#options.store.kv.json<IProjectRecord>(StoreKey.p.record(prefix))
      if (project === undefined || factOf(project).state === 'deleted')
        throw new CatalogFailure(Code.scopeNotFound)
    }
    /** Active delivery pointer for `env`. */
    const pointer = state.pointers[env]
    if (pointer === undefined) throw new CatalogFailure(Code.envUnpublished)
    /** Stored artifact bundle bytes. */
    const bytes = await this.#delivery.readArtifact(ref, pointer.artifactHash)
    if (bytes === null) throw new CatalogFailure(Code.artifactNotFound)
    if ((context.request.headers.get('accept') ?? '').includes('text/html')) {
      /** Project record for display title. */
      const project = await this.#options.store.kv.json<IProjectRecord>(StoreKey.p.record(prefix))
      /** Rendered styled HTML5 built application. */
      const html = await renderPublishedAppHtml(
        this.#options.store.kv,
        this.#tree,
        ref,
        prefix,
        env,
        pointer.buildId,
        project?.title ?? ref.project
      )
      return new Response(html, {
        headers: {
          'content-type': 'text/html; charset=utf-8',
          etag: `"${pointer.artifactHash}-html"`
        }
      })
    }
    return new Response(bytes, {
      headers: {
        'content-type': 'application/octet-stream',
        etag: `"${pointer.artifactHash}"`
      }
    })
  }

  /**
   * `GET …/envs/:env` & `GET …/envs/:env/*`: serves the built static React app (`index.html` and
   * hashed `assets/*.js`, `assets/*.css`) with proper `content-type` for authorized callers.
   */
  async #envSiteRead(context: IByteContext): Promise<Response> {
    const env = parseEnvName(context.params.env, 'env')
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    const state = await this.#delivery.getEnvState(ref)
    if (state.publicRead[env] !== true) {
      if (context.principal.sort === 'none') throw new CatalogFailure(Code.authRequired)
      const allowed = await this.#options.gate.check(
        this.#options.store.kv,
        context.principal,
        { kind: 'project', access: 'read' },
        { level: 'workspace', tenant: ref.tenant, workspace: ref.workspace },
        { project: ref.project }
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
    } else {
      const project = await this.#options.store.kv.json<IProjectRecord>(StoreKey.p.record(prefix))
      if (project === undefined || factOf(project).state === 'deleted') {
        throw new CatalogFailure(Code.scopeNotFound)
      }
    }
    const pointer = state.pointers[env]
    if (pointer === undefined) throw new CatalogFailure(Code.envUnpublished)
    const bytes = await this.#delivery.readArtifact(ref, pointer.artifactHash)
    if (bytes === null) throw new CatalogFailure(Code.artifactNotFound)

    const rawRel = (context.params['*'] ?? '').replace(/^\/+/, '')
    if (rawRel === '') {
      const reqUrl = new URL(context.request.url)
      if (!reqUrl.pathname.endsWith('/')) {
        return new Response(null, {
          status: 302,
          headers: { location: `${reqUrl.pathname}/${reqUrl.search}` }
        })
      }
    }
    const requestedPath = rawRel === '' ? 'index.html' : rawRel
    try {
      const parsed = JSON.parse(new TextDecoder().decode(bytes)) as {
        readonly kind?: string
        readonly files?: readonly {
          readonly path: string
          readonly contentType: string
          readonly bytesBase64: string
        }[]
      }
      if (parsed.kind === 'part-library-v1' && Array.isArray(parsed.files)) {
        const libPath = rawRel === '' ? 'library-manifest.json' : rawRel
        const hit = parsed.files.find((f) => f.path === libPath)
        if (hit === undefined) {
          return new Response('Not found', {
            status: 404,
            headers: { 'content-type': 'text/plain; charset=utf-8' }
          })
        }
        const fileBytes = new Uint8Array(Buffer.from(hit.bytesBase64, 'base64'))
        return new Response(fileBytes, {
          headers: {
            'content-type': hit.contentType,
            'cache-control': 'public, max-age=31536000, immutable'
          }
        })
      }
      if (parsed.kind === 'part-static-site-v1' && Array.isArray(parsed.files)) {
        const hit =
          parsed.files.find((f) => f.path === requestedPath) ??
          (!requestedPath.includes('.')
            ? parsed.files.find((f) => f.path === 'index.html')
            : undefined)
        if (hit === undefined) {
          return new Response('Not found', {
            status: 404,
            headers: { 'content-type': 'text/plain; charset=utf-8' }
          })
        }
        const fileBytes = new Uint8Array(Buffer.from(hit.bytesBase64, 'base64'))
        if (hit.path === 'index.html') {
          return new Response(fileBytes, {
            headers: {
              'content-type': 'text/html; charset=utf-8',
              etag: `"${pointer.artifactHash}-index"`
            }
          })
        }
        return new Response(fileBytes, {
          headers: {
            'content-type': hit.contentType,
            'cache-control': 'public, max-age=31536000, immutable'
          }
        })
      }
    } catch {
      /* Non-manifest legacy artifact falls back to rendered HTML shell. */
    }
    const project = await this.#options.store.kv.json<IProjectRecord>(StoreKey.p.record(prefix))
    const html = await renderPublishedAppHtml(
      this.#options.store.kv,
      this.#tree,
      ref,
      prefix,
      env,
      pointer.buildId,
      project?.title ?? ref.project
    )
    return new Response(html, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        etag: `"${pointer.artifactHash}-site"`
      }
    })
  }

  /** `POST /t/:t/w/:w/libraries`: creates a tenant- or workspace-scoped material library. */
  async #libraryCreate(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Tenant and workspace from route params. */
    const tenant = context.params.tenant as string
    const workspace = context.params.workspace as string
    /** Parsed JSON body. */
    const body = await readJsonObject(context.request)
    if (typeof body.id !== 'string' || !isPlatformId(body.id))
      throw inputIssue('id', 'library id must be a valid platform id')
    /** Library scope (`tenant` or `workspace`, defaulting to `workspace`). */
    const scope = body.scope === undefined ? 'workspace' : body.scope
    if (scope !== 'tenant' && scope !== 'workspace')
      throw inputIssue('scope', 'scope must be tenant or workspace')
    /** Required permission check based on library scope. */
    const allowed =
      scope === 'tenant'
        ? await this.#options.gate.check(
            this.#options.store.kv,
            context.principal,
            { kind: 'tenant', role: 'admin' },
            { level: 'tenant', tenant, command: 'libraryCreate' },
            {}
          )
        : await this.#options.gate.check(
            this.#options.store.kv,
            context.principal,
            { kind: 'workspace', access: 'write' },
            { level: 'workspace', tenant, workspace, command: 'libraryCreate' },
            {}
          )
    if (!allowed.ok) throw new CatalogFailure(allowed.code)
    /** Display title (defaults to library id). */
    const title =
      typeof body.title === 'string' && body.title.trim() !== '' ? body.title.trim() : body.id
    /** Created library record. */
    const library = await this.#options.queue.run(
      [StoreKey.workspaceScope(tenant, workspace)],
      () =>
        this.#libraries.create({
          tenant,
          workspace,
          id: body.id as string,
          title,
          scope,
          actor: context.principal.actor,
          now: context.now()
        })
    )
    return ok({ library })
  }

  /** `GET …/p/:project/libs/:lib`: resolves and reads a visible material library tree. */
  async #libraryRead(context: IByteContext): Promise<Response> {
    /** Optional base revision filter. */
    const since = parseSinceParam(context.request.url)
    /** Requesting project reference and target library id. */
    const requesting = refOf(context)
    const libId = context.params.lib as string
    /** Resolved visible library and tree pull result. */
    const resolved = await this.#libraries.readTreeForProject(
      this.#options.store.kv,
      requesting,
      libId,
      since
    )
    return jsonResponse({
      id: resolved.library.record.id,
      scope: resolved.library.scope,
      workspace: resolved.library.ref.workspace,
      ...resolved.tree
    })
  }

  /**
   * `GET /t/:t/w/:w/monorepo`: the workspace's monorepo scope and the root files rendered from its
   * settings; `monorepo: null` and no files when the workspace is not a monorepo root.
   */
  async #monorepoRead(context: IByteContext): Promise<Response> {
    /** Stored monorepo settings. */
    const monorepo = await workspaceMonorepoOf(
      this.#options.store.kv,
      context.params.tenant as string,
      context.params.workspace as string
    )
    if (monorepo === undefined) return ok({ monorepo: null, files: [] })
    return ok({ monorepo, files: renderMonorepoRoot(monorepo) })
  }

  /**
   * `GET …/presets` and `POST …/cmd/preset.list` at tenant or workspace level: lists the presets
   * visible there (a workspace also sees its own, which replace wider presets of the same id).
   */
  async #presetList(context: IByteContext, asCommand: boolean): Promise<Response> {
    if (asCommand) await readJsonObject(context.request, true)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Workspace id on the workspace routes. */
    const workspace = context.params.workspace
    /** Visible presets. */
    const presets =
      workspace === undefined
        ? await this.#presets.list(tenant)
        : await this.#presets.listForWorkspace(tenant, workspace)
    return asCommand ? ok({ output: { presets }, presets }) : ok({ presets })
  }

  /**
   * `POST …/presets` and `POST …/cmd/preset.create` at tenant or workspace level: creates one
   * preset owned by that tenant or workspace.
   */
  async #presetCreate(context: IByteContext, asCommand: boolean): Promise<Response> {
    this.#admitWrite(context)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Parsed body (unwrapping `{ input }` on the command alias). */
    const raw = await readJsonObject(context.request)
    const parsed = parsePresetBody(asCommand ? unwrapCommandPayload(raw) : raw)
    /** Created version-1 preset record. */
    const preset = await this.#options.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#presets.create({
        ...parsed,
        scope: presetScopeOf(context),
        updatedAt: context.now()
      })
    )
    return asCommand ? ok({ output: { preset }, preset }) : ok({ preset })
  }

  /**
   * `POST …/cmd/preset.update` at tenant or workspace level: edits the preset that tenant or
   * workspace owns and raises its version; projects already started from it stay as they are.
   */
  async #presetUpdate(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Preset id and the fields to change. */
    const { id, patch } = parsePresetEdit(
      unwrapCommandPayload(await readJsonObject(context.request))
    )
    /** Edited preset record. */
    const preset = await this.#options.queue.run(
      [StoreKey.tenant.scope(context.params.tenant as string)],
      () => this.#presets.update(presetScopeOf(context), id, patch, context.now())
    )
    return ok({ output: { preset }, preset })
  }

  /** `POST /t/:t/cmd/preset.plugins`: the plugins a preset may enable, by purpose. */
  async #presetPlugins(context: IByteContext): Promise<Response> {
    await readJsonObject(context.request, true)
    return ok({ output: { groups: PLUGIN_CHOICE_GROUPS }, groups: PLUGIN_CHOICE_GROUPS })
  }
}

/** Scope of a preset route: the workspace in its path, else the tenant. */
function presetScopeOf(context: IByteContext): IPresetScope {
  /** Tenant id. */
  const tenant = context.params.tenant as string
  return context.params.workspace === undefined
    ? { level: 'tenant', tenant }
    : { level: 'workspace', tenant, workspace: context.params.workspace }
}
