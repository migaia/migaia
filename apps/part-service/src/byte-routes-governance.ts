/** Governance, scaffold, and one-time CLI link-code HTTP route handlers split from `byte-routes.ts`. */
import type { AuditAction, IAuditTarget } from '@migaia/part-contract'
import {
  extractDefineMetadataWithOxc,
  readModuleSource,
  setDefineConfigText
} from '@migaia/part-host'
import type { IByteContext } from './command-http.ts'
import type { IPermissionGate } from './commands/engine.ts'
import { DevSessionService } from './dev-sessions.ts'
import { CatalogFailure, Code } from './failure.ts'
import {
  GovernanceScope,
  GovernanceService,
  isGovernanceChannel,
  type IGovernanceProjectHead
} from './governance.ts'
import { LinkCodeService } from './link-code.ts'
import { readGitSettings, readRegistries } from './project-config-files.ts'
import { findPreset } from './presets/index.ts'
import { prefixOf, readProject, type IProjectRef } from './project-core.ts'
import {
  buildScaffoldTreeChanges,
  isProjectPackageManager,
  type IProjectScaffoldInput
} from './project-starter.ts'
import { ProjectTreeStore, sha256Bytes, type ITreeChangeInput } from './project-tree/index.ts'
import type { IProjectRecord } from './records.ts'
import type { ScopeQueue } from './scope-queue.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'
import {
  inputIssue,
  ok,
  readJsonObject,
  refOf,
  unwrapCommandPayload
} from './byte-routes-helpers.ts'

/** UTF-8 decoder of project config bytes. */
const DECODER = new TextDecoder()

/**
 * Plugin ids the `part.config.ts` source `text` enables: the string entries of the literal
 * `plugins` array of its `defineProjectConfig({ … })` call; none when the file has no such
 * literal.
 */
function configuredPlugins(text: string): string[] {
  /** Literal `plugins` value. */
  const plugins = readModuleSource('part.config.ts', text).define?.config.plugins
  /** String entries. */
  const out: string[] = []
  if (Array.isArray(plugins)) for (const id of plugins) if (typeof id === 'string') out.push(id)
  return out
}

/** Scaffold files of `ref` for `input`; a locked Org override refusal becomes `RULE_LOCKED`. */
function scaffoldChanges(
  ref: IProjectRef,
  input: IProjectScaffoldInput
): ReturnType<typeof buildScaffoldTreeChanges> {
  try {
    return buildScaffoldTreeChanges(ref, input)
  } catch (error) {
    /** Host error code of the refusal. */
    const hostCode =
      error !== null && typeof error === 'object' && 'code' in error
        ? (error as { code?: unknown }).code
        : undefined
    if (hostCode === 'PRESET_OVERRIDE_LOCKED')
      throw new CatalogFailure(Code.ruleLocked, { cause: error })
    throw error
  }
}

/** Persisted per-project governance sync lock & 3-way merge base hashes. */
type IGovernanceSyncLock = {
  readonly baseHashes: Readonly<Record<string, string>>
  readonly lockedVersions: Readonly<Record<string, string>>
  readonly history: readonly {
    readonly rev: number
    readonly at: string
    readonly actor: string
    readonly added: readonly string[]
    readonly updated: readonly string[]
    readonly skipped: readonly string[]
    readonly acceptedConflicts: readonly string[]
  }[]
}

/** One detected 3-way conflict between local project edits and upstream governance changes. */
type IGovernanceSyncConflict = {
  readonly path: string
  readonly baseHash: string
  readonly theirsHash: string
  readonly oursHash: string
  readonly kind: string
}

/** Storage key for a project's governance 3-way sync lock record. */
function govSyncLockKey(projectPrefix: string): string {
  return `${projectPrefix}gov/sync-lock`
}

/** Collaborators required by `GovernanceRoutes`. */
export type IGovernanceRoutesDeps = {
  readonly store: CatalogStore
  readonly queue: ScopeQueue
  readonly gate: IPermissionGate
  readonly clock: () => number
  readonly origins?: { readonly console: string; readonly editor?: string }
  readonly tree: ProjectTreeStore
  readonly governance: GovernanceService
  readonly linkCodes: LinkCodeService
  readonly devSessions: DevSessionService
  readonly admitWrite: (context: IByteContext) => void
  readonly assertProjectActive: (kv: ICatalogKv, prefix: string) => Promise<IProjectRecord>
  readonly recordAudit: (
    ref: IProjectRef,
    context: IByteContext,
    command: string,
    action: AuditAction,
    targets: readonly IAuditTarget[]
  ) => Promise<void>
}

/**
 * `source` with the text edit `raw` (`{ path: string[], value: string }`) applied, or unchanged
 * when `raw` is absent. A malformed edit, or a path the source refuses, is an input refusal; the
 * refusing error stays on `cause`.
 */
function editedSource(source: string, raw: unknown, filename: string | undefined): string {
  if (raw === undefined) return source
  /** Edit fields. */
  const edit = (raw ?? {}) as { readonly path?: unknown; readonly value?: unknown }
  if (
    !Array.isArray(edit.path) ||
    edit.path.length === 0 ||
    !edit.path.every((key) => typeof key === 'string') ||
    typeof edit.value !== 'string'
  ) {
    throw inputIssue('edit', OrgText.inspectEditInvalid)
  }
  try {
    return setDefineConfigText(source, edit.path as readonly string[], edit.value, filename)
  } catch (error) {
    throw new CatalogFailure(Code.commandInputInvalid, {
      extra: {
        issues: [{ path: 'edit', message: error instanceof Error ? error.message : String(error) }]
      },
      cause: error
    })
  }
}

/** Handles governance asset CRUD, upstream sync, org summary, project scaffold, and CLI link codes. */
export class GovernanceRoutes {
  /** Collaborators injected from `ProjectBytes`. */
  readonly #deps: IGovernanceRoutesDeps

  /** Constructs a governance route group bound to `deps`. */
  constructor(deps: IGovernanceRoutesDeps) {
    this.#deps = deps
  }

  /** Normalizes a governance scope string (`platform | org | tenant | workspace | project`). */
  #parseGovScope(raw: unknown): GovernanceScope {
    if (raw === 'platform') return GovernanceScope.platform
    if (raw === 'workspace') return GovernanceScope.workspace
    if (raw === 'project') return GovernanceScope.project
    return GovernanceScope.org
  }

  /**
   * Enforces scope-appropriate write RBAC for governance mutations (`upsert`, `ship`, `delete`):
   *
   * - `platform` scope requires platform admin (`owner` role on tenant or explicit platform admin);
   *   regular members and non-owner callers receive 403 `AUTH_FORBIDDEN`.
   * - `org` scope requires tenant `admin` (owner/admin).
   * - `workspace` scope requires workspace `write` grant (or tenant admin).
   * - `project` scope requires project `write` grant (or workspace write / tenant admin).
   */
  async #authorizeGovWrite(
    context: IByteContext,
    tenant: string,
    scope: GovernanceScope,
    workspace: string | undefined,
    project: string | undefined
  ): Promise<void> {
    if (scope === GovernanceScope.platform) {
      const allowed = await this.#deps.gate.check(
        this.#deps.store.kv,
        context.principal,
        { kind: 'tenant', role: 'owner' },
        { level: 'tenant', tenant, command: 'platformGovernanceWrite' },
        {}
      )
      if (!allowed.ok) throw new CatalogFailure(Code.authForbidden)
      return
    }
    if (scope === GovernanceScope.org) {
      const allowed = await this.#deps.gate.check(
        this.#deps.store.kv,
        context.principal,
        { kind: 'tenant', role: 'admin' },
        { level: 'tenant', tenant, command: 'governanceWrite' },
        {}
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
      return
    }
    const ws = workspace?.trim() ?? ''
    if (ws.length === 0) {
      throw inputIssue('workspace', `workspace is required for ${scope} scope`)
    }
    if (scope === GovernanceScope.workspace) {
      const allowed = await this.#deps.gate.check(
        this.#deps.store.kv,
        context.principal,
        { kind: 'workspace', access: 'write' },
        { level: 'workspace', tenant, workspace: ws, command: 'governanceWrite' },
        {}
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
      return
    }
    const proj = project?.trim() ?? ''
    if (proj.length === 0) {
      throw inputIssue('project', 'project is required for project scope')
    }
    const allowed = await this.#deps.gate.check(
      this.#deps.store.kv,
      context.principal,
      { kind: 'project', access: 'write' },
      { level: 'workspace', tenant, workspace: ws, command: 'governanceWrite' },
      { project: proj }
    )
    if (!allowed.ok) throw new CatalogFailure(allowed.code)
  }

  /**
   * `POST /t/:t/cmd/governance.inspectSource`: parses unit source on the server via `oxc`. With
   * `edit: { path, value }` it first replaces the text at that config path, and answers the
   * rewritten `source` next to its metadata; nothing is stored. A path the draft does not have, or
   * one that ends at a non-text value, is an input refusal carrying the parser's coded error.
   */
  async inspectSource(context: IByteContext): Promise<Response> {
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    const filename = typeof payload.filename === 'string' ? payload.filename : undefined
    /** Draft source, after the requested text edit when there is one. */
    const source = editedSource(
      typeof payload.source === 'string' ? payload.source : '',
      payload.edit,
      filename
    )
    const extracted = extractDefineMetadataWithOxc(source, filename)
    /** Answer: metadata plus the source it was read from. */
    const output = { ...extracted, source }
    return ok({ output, ...output })
  }

  /** `POST /t/:t/cmd/governance.list`: lists persisted four-tier governance assets. */
  async list(context: IByteContext): Promise<Response> {
    /** Optional query body (`{ includePlatform?: boolean }`). */
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Persisted governance records (including platform tier when requested). */
    const items = await this.#deps.governance.list(this.#deps.store.kv, tenant, {
      includePlatform: payload.includePlatform === true
    })
    return ok({ output: { items }, items })
  }

  /** `POST /t/:t/cmd/governance.orgSummary`: computes real Org Overview KPIs and inheritance matrix. */
  async orgSummary(context: IByteContext): Promise<Response> {
    await readJsonObject(context.request, true)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Projects with their head hashes, plus workspace and build counts. */
    const heads = await this.#projectHeads(tenant)
    /** Computed org governance summary. */
    const summary = await this.#deps.governance.orgSummary(
      this.#deps.store.kv,
      tenant,
      heads.workspacesCount,
      heads.projects,
      heads.buildsCount
    )
    return ok({ output: summary, ...summary })
  }

  /**
   * Every project of `tenant` with the file hashes of its tree head, and the counts of workspaces
   * and recorded builds met on the way. One scan per workspace and one head read per project.
   */
  async #projectHeads(tenant: string): Promise<{
    readonly projects: readonly IGovernanceProjectHead[]
    readonly workspacesCount: number
    readonly buildsCount: number
  }> {
    /** Workspace records under the tenant. */
    const wsEntries = await this.#deps.store.kv.scan(StoreKey.tenant.workspacePrefix(tenant))
    /** Project entries with pre-indexed head file hashes. */
    const projects: IGovernanceProjectHead[] = []
    /** Total recorded builds across all projects in the tenant. */
    let buildsCount = 0

    for (const wsEntry of wsEntries) {
      const workspace = decodeURIComponent(
        wsEntry.key.slice(StoreKey.tenant.workspacePrefix(tenant).length)
      )
      const projPrefix = `t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/`
      const projRows = await this.#deps.store.kv.scan<IProjectRecord>(projPrefix)
      /** Deduplicated project slugs in this workspace. */
      const seenProj = new Set<string>()
      for (const row of projRows) {
        const rest = row.key.slice(projPrefix.length)
        const slash = rest.indexOf('/')
        const projId = decodeURIComponent(slash === -1 ? rest : rest.slice(0, slash))
        if (rest.includes('/builds/')) buildsCount += 1
        if (seenProj.has(projId)) continue
        seenProj.add(projId)
        const prefix = StoreKey.projectScope(tenant, workspace, projId)
        const head = await this.#deps.tree.readHead(this.#deps.store.kv, prefix)
        const fileHashes = new Map<string, string>()
        for (const [path, meta] of Object.entries(head.files)) {
          fileHashes.set(path, meta.hash)
        }
        projects.push({ workspace, project: projId, fileHashes })
      }
    }
    return { projects, workspacesCount: wsEntries.length, buildsCount }
  }

  /** Validates and normalizes one governance upsert payload item. */
  #parseGovUpsertItem(
    raw: unknown,
    fieldPrefix: string
  ): Parameters<GovernanceService['upsert']>[2] {
    if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
      throw inputIssue(fieldPrefix || 'input', 'governance asset item must be an object')
    }
    /** Record view of the raw item payload. */
    const item = raw as Record<string, unknown>
    /** Normalized target governance scope. */
    const scope = this.#parseGovScope(item.scope)
    /** Optional workspace qualifier. */
    const workspace = typeof item.workspace === 'string' ? item.workspace : undefined
    /** Optional project qualifier. */
    const project = typeof item.project === 'string' ? item.project : undefined
    if (typeof item.id !== 'string' || item.id.trim().length === 0) {
      throw inputIssue(`${fieldPrefix}id`, 'asset id is required')
    }
    if (typeof item.source !== 'string' || item.source.trim().length === 0) {
      throw inputIssue(`${fieldPrefix}source`, 'asset source is required')
    }
    return {
      id: item.id,
      ...(typeof item.kind === 'string' && item.kind.trim().length > 0 ? { kind: item.kind } : {}),
      scope,
      ...(workspace !== undefined ? { workspace } : {}),
      ...(project !== undefined ? { project } : {}),
      name: typeof item.name === 'string' ? item.name : item.id,
      ...(typeof item.version === 'string' ? { version: item.version } : {}),
      source: item.source,
      ...(typeof item.channel === 'string' ? { channel: item.channel } : {})
    }
  }

  /**
   * `POST /t/:t/cmd/governance.upsert`: validates source and persists either a single asset or an
   * atomic batch (`{ items: [...] }`).
   */
  async upsert(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Command input payload. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    if (Array.isArray(payload.items)) {
      /** Parsed batch items in request order. */
      const parsed: Parameters<GovernanceService['upsert']>[2][] = []
      /** Deduplicated `(scope, workspace, project)` authorization keys. */
      const seenScopes = new Set<string>()
      /** Unique targets requiring RBAC authorization. */
      const authTargets: {
        readonly scope: GovernanceScope
        readonly workspace?: string
        readonly project?: string
      }[] = []
      for (let i = 0; i < payload.items.length; i += 1) {
        const item = this.#parseGovUpsertItem(payload.items[i], `items[${i}].`)
        parsed.push(item)
        const scopeKey = `${item.scope}\0${item.workspace ?? ''}\0${item.project ?? ''}`
        if (!seenScopes.has(scopeKey)) {
          seenScopes.add(scopeKey)
          authTargets.push({
            scope: item.scope,
            ...(item.workspace !== undefined ? { workspace: item.workspace } : {}),
            ...(item.project !== undefined ? { project: item.project } : {})
          })
        }
      }
      for (const target of authTargets) {
        await this.#authorizeGovWrite(
          context,
          tenant,
          target.scope,
          target.workspace,
          target.project
        )
      }
      /** Timestamp shared by all items in the batch. */
      const now = context.now()
      /** Saved governance asset records in request order. */
      const saved = await this.#deps.queue.run([StoreKey.tenant.scope(tenant)], () =>
        this.#deps.store.transaction(async (tx) => {
          const records: Awaited<ReturnType<GovernanceService['upsert']>>[] = []
          for (const item of parsed) {
            records.push(
              await this.#deps.governance.upsert(tx, tenant, item, context.principal.actor, now)
            )
          }
          return records
        })
      )
      return ok({
        output: { items: saved, count: saved.length },
        items: saved,
        count: saved.length
      })
    }
    /** Validated single-item payload. */
    const item = this.#parseGovUpsertItem(payload, '')
    await this.#authorizeGovWrite(context, tenant, item.scope, item.workspace, item.project)
    /** Persisted governance asset record. */
    const asset = await this.#deps.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#deps.governance.upsert(
        this.#deps.store.kv,
        tenant,
        item,
        context.principal.actor,
        context.now()
      )
    )
    return ok({ output: { asset }, asset })
  }

  /**
   * `POST /t/:t/cmd/governance.ship`: bumps the version and ships one asset on a delivery channel
   * with an optional changelog note. The answer adds the release diff and the projects offered the
   * upgrade; with `dryRun: true` nothing is stored. An unknown channel is refused.
   */
  async ship(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const tenant = context.params.tenant as string
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    const scope = this.#parseGovScope(payload.scope)
    const workspace = typeof payload.workspace === 'string' ? payload.workspace : undefined
    const project = typeof payload.project === 'string' ? payload.project : undefined
    await this.#authorizeGovWrite(context, tenant, scope, workspace, project)
    if (typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      throw inputIssue('id', 'asset id is required')
    }
    if (typeof payload.kind !== 'string' || payload.kind.trim().length === 0) {
      throw inputIssue('kind', 'asset kind is required')
    }
    const bump =
      payload.bump === 'major' || payload.bump === 'minor' || payload.bump === 'patch'
        ? payload.bump
        : 'patch'
    /** Release channel: a delivery environment name, `staging` when absent. */
    const channel = payload.channel === undefined ? 'staging' : payload.channel
    if (!isGovernanceChannel(channel)) {
      throw inputIssue('channel', OrgText.shipChannelInvalid)
    }
    const result = await this.#deps.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#deps.governance.ship(
        this.#deps.store.kv,
        tenant,
        {
          id: payload.id as string,
          kind: payload.kind as string,
          scope,
          ...(workspace !== undefined ? { workspace } : {}),
          ...(project !== undefined ? { project } : {}),
          bump,
          channel,
          ...(typeof payload.changelog === 'string' ? { changelog: payload.changelog } : {}),
          ...(payload.dryRun === true ? { dryRun: true } : {})
        },
        context.principal.actor,
        context.now()
      )
    )
    /** Projects offered this release. */
    const consumers = await this.#deps.governance.consumersOf(
      this.#deps.store.kv,
      tenant,
      result.asset,
      (await this.#projectHeads(tenant)).projects
    )
    /** Ship answer with its consumers. */
    const output = { ...result, consumers }
    return ok({ output, ...output })
  }

  /** `POST /t/:t/cmd/governance.delete`: deletes one persisted governance asset. */
  async remove(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const tenant = context.params.tenant as string
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    const scope = this.#parseGovScope(payload.scope)
    const workspace = typeof payload.workspace === 'string' ? payload.workspace : undefined
    const project = typeof payload.project === 'string' ? payload.project : undefined
    await this.#authorizeGovWrite(context, tenant, scope, workspace, project)
    if (typeof payload.id !== 'string' || payload.id.trim().length === 0) {
      throw inputIssue('id', 'asset id is required')
    }
    if (typeof payload.kind !== 'string' || payload.kind.trim().length === 0) {
      throw inputIssue('kind', 'asset kind is required')
    }
    const result = await this.#deps.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#deps.governance.remove(this.#deps.store.kv, tenant, {
        id: payload.id as string,
        kind: payload.kind as string,
        scope,
        ...(workspace !== undefined ? { workspace } : {}),
        ...(project !== undefined ? { project } : {})
      })
    )
    return ok({ output: result, ...result })
  }

  /**
   * `POST /t/:t/w/:w/p/:p/cmd/governance.sync`: safe 3-way upstream governance sync.
   *
   * Defaults to `dryRun: true` (unless `apply === true` or `dryRun === false`), compares stored
   * `baseHash` vs upstream `theirsHash` vs project `oursHash`, honours per-file `decisions`
   * (`'accept' | 'skip'`) and `lockedVersions`, never overwrites unresolved local edits, and
   * records sync history + audit events.
   */
  async sync(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#deps.assertProjectActive(this.#deps.store.kv, prefix)
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    /** Dry-run by default unless `apply === true` or `dryRun === false`. */
    const dryRun = typeof payload.dryRun === 'boolean' ? payload.dryRun : payload.apply !== true
    /** Per-file caller conflict decisions (`accept` or `skip`). */
    const decisions =
      payload.decisions !== null && typeof payload.decisions === 'object'
        ? (payload.decisions as Readonly<Record<string, unknown>>)
        : {}
    /** Optional caller-provided version locks keyed by file path or `kind:id`. */
    const inputLocks =
      payload.lockedVersions !== null && typeof payload.lockedVersions === 'object'
        ? (payload.lockedVersions as Readonly<Record<string, unknown>>)
        : {}

    const resolved = await this.#deps.governance.resolveProjectFiles(
      this.#deps.store.kv,
      ref.tenant,
      ref.workspace,
      ref.project
    )
    const head = await this.#deps.tree.readHead(this.#deps.store.kv, prefix)
    /** Existing 3-way sync lock record for this project. */
    const prevLock = (await this.#deps.store.kv.json<IGovernanceSyncLock>(
      govSyncLockKey(prefix)
    )) ?? { baseHashes: {}, lockedVersions: {}, history: [] }
    /** Merged version locks (`prevLock` + caller `lockedVersions`). */
    const mergedLocks: Record<string, string> = { ...prevLock.lockedVersions }
    for (const [k, v] of Object.entries(inputLocks)) {
      if (typeof v === 'string' && v.trim().length > 0) mergedLocks[k] = v.trim()
    }

    const encoder = new TextEncoder()
    const added: string[] = []
    const updated: string[] = []
    const upToDate: string[] = []
    const conflicts: IGovernanceSyncConflict[] = []
    const locked: string[] = []
    const skipped: string[] = []
    const acceptedConflicts: string[] = []
    const changes: ITreeChangeInput[] = []
    const nextBaseHashes: Record<string, string> = { ...prevLock.baseHashes }

    for (const item of resolved) {
      const bytes = encoder.encode(`${item.asset.source.trimEnd()}\n`)
      const theirsHash = sha256Bytes(bytes)
      const oursHash = head.files[item.path]?.hash
      const baseHash = prevLock.baseHashes[item.path]
      const decision = decisions[item.path]
      const pinnedVersion =
        mergedLocks[item.path] ?? mergedLocks[`${item.asset.kind}:${item.asset.id}`]

      if (pinnedVersion !== undefined && pinnedVersion !== item.asset.version) {
        locked.push(item.path)
        continue
      }
      if (oursHash === undefined) {
        if (decision === 'skip') {
          skipped.push(item.path)
        } else {
          added.push(item.path)
          changes.push({ path: item.path, bytes, hash: theirsHash })
          nextBaseHashes[item.path] = theirsHash
        }
        continue
      }
      if (oursHash === theirsHash) {
        upToDate.push(item.path)
        nextBaseHashes[item.path] = theirsHash
        continue
      }
      /** Local project modified the file since last sync when `oursHash !== baseHash`. */
      const isLocalConflict = baseHash !== undefined && oursHash !== baseHash
      if (isLocalConflict) {
        if (decision === 'accept') {
          acceptedConflicts.push(item.path)
          updated.push(item.path)
          changes.push({ path: item.path, bytes, hash: theirsHash })
          nextBaseHashes[item.path] = theirsHash
        } else {
          conflicts.push({
            path: item.path,
            baseHash,
            theirsHash,
            oursHash,
            kind: item.asset.kind
          })
          if (decision === 'skip') skipped.push(item.path)
        }
        continue
      }
      if (decision === 'skip') {
        skipped.push(item.path)
      } else {
        updated.push(item.path)
        changes.push({ path: item.path, bytes, hash: theirsHash })
        nextBaseHashes[item.path] = theirsHash
      }
    }

    if (dryRun || changes.length === 0) {
      const result = {
        applied: false,
        dryRun,
        rev: head.rev,
        added,
        updated,
        upToDate,
        conflicts,
        locked,
        skipped
      }
      return ok({ output: result, ...result })
    }

    const now = context.now()
    const pushed = await this.#deps.queue.run([prefix], async () => {
      const latest = await this.#deps.tree.readHead(this.#deps.store.kv, prefix)
      return this.#deps.store.transaction(async (tx) => {
        const committed = await this.#deps.tree.putTree(tx, prefix, {
          base: latest.rev,
          changes,
          actor: context.principal.actor,
          now,
          reason: 'governance.sync'
        })
        const nextHistory = [
          ...prevLock.history.slice(-49),
          {
            rev: committed.rev,
            at: now,
            actor: context.principal.actor,
            added,
            updated,
            skipped,
            acceptedConflicts
          }
        ]
        await tx.put(govSyncLockKey(prefix), {
          baseHashes: nextBaseHashes,
          lockedVersions: mergedLocks,
          history: nextHistory
        } satisfies IGovernanceSyncLock)
        return committed
      })
    })
    await this.#deps.recordAudit(ref, context, 'governance.sync', 'command', [
      { module: ref.project }
    ])
    const result = {
      applied: true,
      dryRun: false,
      rev: pushed.rev,
      added,
      updated,
      upToDate,
      conflicts,
      locked,
      skipped
    }
    return ok({ output: result, ...result })
  }

  /** `POST /t/:t/w/:w/p/:p/cmd/project.applyScaffold`: derives and commits preset scaffold files. */
  async applyScaffold(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#deps.assertProjectActive(this.#deps.store.kv, prefix)
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    const rawTheme =
      payload.themeStrategy !== null && typeof payload.themeStrategy === 'object'
        ? (payload.themeStrategy as Record<string, unknown>)
        : undefined
    const scaffoldInput: IProjectScaffoldInput = {
      ...(typeof payload.presetId === 'string' ? { presetId: payload.presetId } : {}),
      ...(typeof payload.packageScope === 'string' ? { packageScope: payload.packageScope } : {}),
      ...(payload.projectKind === 'library' || payload.projectKind === 'app'
        ? { projectKind: payload.projectKind }
        : {}),
      ...(rawTheme !== undefined
        ? {
            themeStrategy: {
              ...(rawTheme.mode === 'global-style' ||
              rawTheme.mode === 'hybrid' ||
              rawTheme.mode === 'style-hooks'
                ? { mode: rawTheme.mode }
                : {}),
              ...(rawTheme.entryCss === 'root.css' || rawTheme.entryCss === 'main.css'
                ? { entryCss: rawTheme.entryCss }
                : {}),
              ...(rawTheme.tokenCss === 'token.css' ? { tokenCss: 'token.css' as const } : {}),
              ...(typeof rawTheme.importTokensInEntry === 'boolean'
                ? { importTokensInEntry: rawTheme.importTokensInEntry }
                : {})
            }
          }
        : {}),
      ...(typeof payload.private === 'boolean' ? { private: payload.private } : {}),
      ...(typeof payload.sideEffects === 'boolean' || Array.isArray(payload.sideEffects)
        ? { sideEffects: payload.sideEffects as boolean | readonly string[] }
        : {}),
      ...(typeof payload.repository === 'string' ? { repository: payload.repository } : {}),
      ...(payload.customScripts !== null && typeof payload.customScripts === 'object'
        ? { customScripts: payload.customScripts as Readonly<Record<string, string>> }
        : {}),
      ...(payload.projectOverrides !== null && typeof payload.projectOverrides === 'object'
        ? { projectOverrides: payload.projectOverrides as Readonly<Record<string, string>> }
        : {}),
      ...readToolchain(payload)
    }
    /** Committed revision and written paths. */
    const { rev, files } = await this.#deps.queue.run([prefix], () =>
      this.#commitScaffold(context, ref, scaffoldInput)
    )
    return ok({ output: { rev, files }, rev, files })
  }

  /**
   * Derives the scaffold of `ref` from `input` and the plugins its current `part.config.ts`
   * enables, and commits it on the current head. Runs inside the project queue, so the plugins and
   * the base revision come from the same head.
   */
  async #commitScaffold(
    context: IByteContext,
    ref: IProjectRef,
    input: IProjectScaffoldInput
  ): Promise<{ readonly rev: number; readonly files: readonly string[] }> {
    /** Project scope prefix. */
    const prefix = prefixOf(ref)
    /** Current head. */
    const head = await this.#deps.tree.readHead(this.#deps.store.kv, prefix)
    /** Hash of the project config, when the tree has one. */
    const configHash = head.files['part.config.ts']?.hash
    /** Project config bytes. */
    const configBytes =
      configHash === undefined
        ? undefined
        : await this.#deps.tree.readBlob(this.#deps.store.kv, prefix, configHash)
    /** Saved preset the project started from, whose colors the theme keeps. */
    const preset = (await readProject(this.#deps.store.kv, prefix)).preset
    /** Stored record of that preset. */
    const saved =
      preset === undefined
        ? undefined
        : await findPreset(this.#deps.store.kv, ref.tenant, ref.workspace, preset.id)
    /** Files to write. */
    const changes = scaffoldChanges(ref, {
      ...input,
      ...(saved === undefined ? {} : { lightVars: saved.tailwind.lightVars }),
      plugins: configBytes === undefined ? [] : configuredPlugins(DECODER.decode(configBytes))
    })
    /** Committed tree. */
    const pushed = await this.#deps.store.transaction((tx) =>
      this.#deps.tree.putTree(tx, prefix, {
        base: head.rev,
        changes,
        actor: context.principal.actor,
        now: context.now(),
        reason: 'project.applyScaffold'
      })
    )
    return { rev: pushed.rev, files: changes.map((c) => c.path) }
  }

  /** `POST /t/:t/w/:w/p/:p/cmd/link.mintCode`: mints a 5-minute one-time CLI link code. */
  async mintLinkCode(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#deps.assertProjectActive(this.#deps.store.kv, prefix)
    await readJsonObject(context.request, true)
    const minted = await this.#deps.linkCodes.mint(
      this.#deps.store.kv,
      ref,
      context.principal.actor,
      this.#deps.clock()
    )
    return ok({ output: minted, ...minted })
  }

  /** `POST /link/redeem`: atomically consumes a one-time CLI link code. */
  async redeemLinkCode(context: IByteContext): Promise<Response> {
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    if (typeof payload.code !== 'string' || payload.code.trim().length === 0) {
      throw inputIssue('code', 'link code is required')
    }
    const redeemed = await this.#deps.store.transaction((tx) =>
      this.#deps.linkCodes.redeem(tx, payload.code as string, this.#deps.clock())
    )
    const enriched = {
      ...redeemed,
      ...(this.#deps.origins?.console ? { consoleOrigin: this.#deps.origins.console } : {}),
      ...(this.#deps.origins?.editor ? { editorOrigin: this.#deps.origins.editor } : {})
    }
    return ok({ output: enriched, ...enriched })
  }

  /** `POST /t/:t/w/:w/p/:p/dev-sessions`: registers or heartbeats the caller's local dev server. */
  async registerDevSession(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#deps.assertProjectActive(this.#deps.store.kv, prefix)
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    const userId = context.principal.id
    if (payload.heartbeat === true) {
      const ttlMs = typeof payload.ttlMs === 'number' ? payload.ttlMs : undefined
      const refreshed = await this.#deps.devSessions.heartbeat(
        this.#deps.store.kv,
        prefix,
        userId,
        this.#deps.clock(),
        ttlMs
      )
      if (refreshed !== undefined) return ok({ output: { session: refreshed }, session: refreshed })
    }
    const origin = typeof payload.origin === 'string' ? payload.origin.trim() : ''
    if (origin.length === 0) throw inputIssue('origin', 'dev server origin is required')
    const folderPath = typeof payload.folderPath === 'string' ? payload.folderPath.trim() : ''
    const pid =
      typeof payload.pid === 'number' && Number.isSafeInteger(payload.pid) ? payload.pid : 0
    const ttlMs = typeof payload.ttlMs === 'number' ? payload.ttlMs : undefined
    const session = await this.#deps.devSessions.register(
      this.#deps.store.kv,
      prefix,
      { userId, origin, folderPath, pid, ...(ttlMs !== undefined ? { ttlMs } : {}) },
      this.#deps.clock()
    )
    return ok({ output: { session }, session })
  }

  /**
   * `GET /t/:t/w/:w/p/:p/dev-sessions`: lists active per-project dev sessions and caller's own
   * session.
   */
  async listDevSessions(context: IByteContext): Promise<Response> {
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    const sessions = await this.#deps.devSessions.list(
      this.#deps.store.kv,
      prefix,
      this.#deps.clock()
    )
    const mine = sessions.find((s) => s.userId === context.principal.id) ?? null
    return ok({ output: { sessions, mine }, sessions, mine })
  }

  /** `DELETE /t/:t/w/:w/p/:p/dev-sessions`: unregisters the calling user's dev session. */
  async removeDevSession(context: IByteContext): Promise<Response> {
    this.#deps.admitWrite(context)
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    const removed = await this.#deps.devSessions.remove(
      this.#deps.store.kv,
      prefix,
      context.principal.id
    )
    return ok({ output: { removed }, removed })
  }
}

/**
 * Toolchain choices of an `applyScaffold` payload: package manager, lint, format and path aliases.
 * Throws `COMMAND_INPUT_INVALID` for a package manager the platform does not offer or aliases that
 * are not string patterns to `./` targets.
 */
function readToolchain(payload: Readonly<Record<string, unknown>>): Partial<IProjectScaffoldInput> {
  if (payload.packageManager !== undefined && !isProjectPackageManager(payload.packageManager))
    throw inputIssue('packageManager', OrgText.packageManagerInvalid)
  /** Raw aliases. */
  const aliases = payload.pathAliases
  if (aliases !== undefined && !isPathAliasMap(aliases))
    throw inputIssue('pathAliases', OrgText.pathAliasesInvalid)
  return {
    ...(payload.packageManager !== undefined ? { packageManager: payload.packageManager } : {}),
    ...(typeof payload.lint === 'boolean' ? { lint: payload.lint } : {}),
    ...(typeof payload.format === 'boolean' ? { format: payload.format } : {}),
    ...(aliases !== undefined ? { pathAliases: aliases } : {}),
    ...readBunTools(payload),
    ...readProjectConfig(payload)
  }
}

/**
 * Bun's formatter and type checker of a payload. Throws `COMMAND_INPUT_INVALID` for an unknown
 * tool, or for a bun tool in a project whose package manager is not bun.
 */
function readBunTools(payload: Readonly<Record<string, unknown>>): Partial<IProjectScaffoldInput> {
  const { formatter, typeChecker } = payload
  if (formatter !== undefined && formatter !== 'oxfmt' && formatter !== 'bun')
    throw inputIssue('formatter', OrgText.formatterInvalid)
  if (typeChecker !== undefined && typeChecker !== 'tsc' && typeChecker !== 'bun')
    throw inputIssue('typeChecker', OrgText.typeCheckerInvalid)
  if (payload.packageManager !== 'bun' && (formatter === 'bun' || typeChecker === 'bun'))
    throw inputIssue(formatter === 'bun' ? 'formatter' : 'typeChecker', OrgText.bunToolsNeedBun)
  return {
    ...(formatter !== undefined ? { formatter } : {}),
    ...(typeChecker !== undefined ? { typeChecker } : {})
  }
}

/**
 * Package registries and git settings of a payload. Throws `COMMAND_INPUT_INVALID` when either is
 * not what `.npmrc` or `.gitconfig` can safely hold.
 */
function readProjectConfig(
  payload: Readonly<Record<string, unknown>>
): Partial<IProjectScaffoldInput> {
  /** Read registries, when given. */
  const registries =
    payload.registries !== undefined ? readRegistries(payload.registries) : undefined
  if (payload.registries !== undefined && registries === undefined)
    throw inputIssue('registries', OrgText.registriesInvalid)
  /** Read git settings, when given. */
  const gitConfig = payload.gitConfig !== undefined ? readGitSettings(payload.gitConfig) : undefined
  if (payload.gitConfig !== undefined && gitConfig === undefined)
    throw inputIssue('gitConfig', OrgText.gitConfigInvalid)
  return {
    ...(registries !== undefined ? { registries } : {}),
    ...(gitConfig !== undefined ? { gitConfig } : {})
  }
}

/** Whether `value` maps non-empty patterns to targets inside the project (`./…`). */
function isPathAliasMap(value: unknown): value is Readonly<Record<string, string>> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  for (const [pattern, target] of Object.entries(value)) {
    if (pattern.trim() === '' || typeof target !== 'string') return false
    if (!target.startsWith('./') || target.split('/').includes('..')) return false
  }
  return true
}
