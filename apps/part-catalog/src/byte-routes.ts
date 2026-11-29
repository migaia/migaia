import type { AuditAction, IAuditTarget } from '@migaia/part-contract'
import { isPlatformId } from '@migaia/part-contract'
import type { AuditTrail, IAuditFilter } from './audit.ts'
import { DeliveryBuildService } from './build/index.ts'
import { renderPublishedAppHtml } from './build/app-html.ts'
import type { IByteContext, IByteHandlers } from './command-http.ts'
import type { IPermissionGate } from './commands/engine.ts'
import { copyProject } from './copy.ts'
import { CatalogFailure, Code } from './failure.ts'
import { GovernanceScope, GovernanceService } from './governance.ts'
import { authorOf } from './history-index.ts'
import { IntegrationsService } from './integrations-service.ts'
import { LibraryService } from './libraries.ts'
import { LinkCodeService } from './link-code.ts'
import { MaterialCenterService } from './material-center.ts'
import {
  PresetService,
  type IPresetShadcnConfig,
  type IPresetTailwindConfig
} from './presets/index.ts'
import { factOf, prefixOf, type IProjectRef } from './project-core.ts'
import { ProjectMapService } from './project-map.ts'
import { buildScaffoldTreeChanges, type IProjectScaffoldInput } from './project-starter.ts'
import { ProjectTreeStore, sha256Bytes, type ITreeChangeInput } from './project-tree/index.ts'
import type { IProjectRecord } from './records.ts'
import type { ScopeQueue } from './scope-queue.ts'
import type { CatalogStore, ICatalogKv } from './store.ts'
import {
  ByteHeader,
  ENVIRONMENTS,
  StoreKey,
  WRITE_LIMIT_PER_MINUTE,
  type IEnvironment
} from './text.ts'
import type { WriteLimiter } from './tokens.ts'

/** Collaborators of the project byte routes. */
export type IProjectBytesOptions = {
  readonly store: CatalogStore
  readonly audit: AuditTrail
  readonly queue: ScopeQueue
  readonly limiter: WriteLimiter
  readonly gate: IPermissionGate
  readonly clock: () => number
  /** Service log for reporting best-effort failure-audit errors. */
  readonly log?: (message: string, fields: Readonly<Record<string, unknown>>) => void
}

/** Project of a byte route. */
function refOf(context: IByteContext): IProjectRef {
  return {
    tenant: context.params.tenant as string,
    workspace: context.params.workspace as string,
    project: context.params.project as string
  }
}

/** `{ ok: true, … }` JSON response. */
function ok(extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ ok: true, ...extra }), {
    headers: { 'content-type': ByteHeader.json }
  })
}

/** Valid shadcn base libraries accepted by preset creation. */
const SHADCN_BASES = ['radix', 'base', 'aria'] as const

/** Maximum caller-specified build timeout in milliseconds (10 minutes). */
const MAX_BUILD_TIMEOUT_MS = 10 * 60 * 1000

/** Parsed body of `PUT .../tree`. */
type IParsedTreePush = {
  readonly base: number
  readonly changes: readonly ITreeChangeInput[]
  readonly deletes: readonly string[]
}

/** Parsed target payload of `POST .../copy`. */
type IParsedCopyTarget = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
  readonly title: string
  readonly description?: string
}

/** Parsed optional fields of `POST .../builds`. */
type IParsedBuildBody = {
  readonly rev?: number
  readonly timeoutMs?: number
  readonly allowedHosts?: readonly string[]
}

/** Parsed fields of `POST /t/:t/presets` or `preset.create`. */
type IParsedPresetInput = {
  readonly id: string
  readonly name: string
  readonly shadcn: IPresetShadcnConfig
  readonly tailwind: IPresetTailwindConfig
  readonly components: readonly string[]
  readonly defaultPlugins: readonly string[]
}

/** True for a plain non-array object. */
function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Builds a `422 COMMAND_INPUT_INVALID` failure with one field issue. */
function inputIssue(path: string, message: string): CatalogFailure {
  return new CatalogFailure(Code.commandInputInvalid, { extra: { issues: [{ path, message }] } })
}

/** Serializes any value as a JSON HTTP response. */
function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': ByteHeader.json }
  })
}

/** Parses one JSON object request body, optionally accepting an empty body as `{}`. */
async function readJsonObject(
  request: Request,
  allowEmpty = false
): Promise<Record<string, unknown>> {
  /** Raw UTF-8 text body. */
  const text = await request.text()
  if (text.trim() === '') {
    if (allowEmpty) return {}
    throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  }
  /** Parsed JSON value. */
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (error) {
    throw new CatalogFailure(Code.requestInvalid, { status: 400, cause: error })
  }
  if (!isPlainObject(parsed)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  return parsed
}

/** Unwraps `{ input: { ... } }` envelopes on console command aliases while accepting flat bodies. */
function unwrapCommandPayload(body: Record<string, unknown>): Record<string, unknown> {
  return isPlainObject(body.input) ? body.input : body
}

/** Parses an optional `?since=<non-negative integer>` query parameter. */
function parseSinceParam(url: string): number | undefined {
  /** Raw query value. */
  const raw = new URL(url).searchParams.get('since')
  if (raw === null || raw === '') return undefined
  if (!/^\d+$/.test(raw)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  /** Parsed integer revision. */
  const value = Number(raw)
  if (!Number.isSafeInteger(value)) throw new CatalogFailure(Code.requestInvalid, { status: 400 })
  return value
}

/** Validates and decodes a `PUT .../tree` JSON body. */
function parseTreePushBody(body: Record<string, unknown>): IParsedTreePush {
  if (typeof body.base !== 'number' || !Number.isSafeInteger(body.base) || body.base < 0)
    throw inputIssue('base', 'base must be a non-negative integer')
  if (body.changes !== undefined && !Array.isArray(body.changes))
    throw inputIssue('changes', 'changes must be an array')
  if (body.deletes !== undefined && !Array.isArray(body.deletes))
    throw inputIssue('deletes', 'deletes must be an array')
  /** UTF-8 text encoder for inline `content` changes. */
  const encoder = new TextEncoder()
  /** Decoded file changes. */
  const changes: ITreeChangeInput[] = []
  for (const item of (body.changes ?? []) as unknown[]) {
    if (!isPlainObject(item) || typeof item.path !== 'string')
      throw inputIssue('changes', 'each change requires a string path')
    if (item.hash !== undefined && typeof item.hash !== 'string')
      throw inputIssue('changes.hash', 'hash must be a string')
    /** Raw file bytes decoded from base64 or UTF-8 text. */
    let bytes: Uint8Array
    if (typeof item.bytesBase64 === 'string') {
      bytes = new Uint8Array(Buffer.from(item.bytesBase64, 'base64'))
    } else if (typeof item.content === 'string') {
      bytes = encoder.encode(item.content)
    } else {
      throw inputIssue('changes', 'each change requires bytesBase64 or content')
    }
    changes.push({
      path: item.path,
      bytes,
      ...(item.hash === undefined ? {} : { hash: item.hash })
    })
  }
  /** Validated deleted paths. */
  const deletes: string[] = []
  for (const entry of (body.deletes ?? []) as unknown[]) {
    if (typeof entry !== 'string') throw inputIssue('deletes', 'each delete path must be a string')
    deletes.push(entry)
  }
  return { base: body.base, changes, deletes }
}

/** Validates and normalizes the target fields of `POST .../copy`. */
function parseCopyBody(body: Record<string, unknown>, source: IProjectRef): IParsedCopyTarget {
  /** Target project id from `project`, `name`, or `id`. */
  const project =
    typeof body.project === 'string'
      ? body.project
      : typeof body.name === 'string'
        ? body.name
        : typeof body.id === 'string'
          ? body.id
          : undefined
  if (project === undefined || !isPlatformId(project))
    throw inputIssue('project', 'target project id is required and must be a valid platform id')
  /** Target tenant (defaults to source tenant). */
  const tenant = body.tenant === undefined ? source.tenant : body.tenant
  if (typeof tenant !== 'string' || !isPlatformId(tenant))
    throw inputIssue('tenant', 'target tenant must be a valid platform id')
  /** Target workspace (defaults to source workspace). */
  const workspace = body.workspace === undefined ? source.workspace : body.workspace
  if (typeof workspace !== 'string' || !isPlatformId(workspace))
    throw inputIssue('workspace', 'target workspace must be a valid platform id')
  /** Display title (defaults to target project id). */
  const title =
    typeof body.title === 'string' && body.title.trim() !== '' ? body.title.trim() : project
  if (body.description !== undefined && typeof body.description !== 'string')
    throw inputIssue('description', 'description must be a string')
  return {
    tenant,
    workspace,
    project,
    title,
    ...(body.description === undefined ? {} : { description: body.description })
  }
}

/** Validates optional options of `POST .../builds`. */
function parseBuildBody(body: Record<string, unknown>): IParsedBuildBody {
  /** Optional explicit tree revision. */
  let rev: number | undefined
  if (body.rev !== undefined) {
    if (typeof body.rev !== 'number' || !Number.isSafeInteger(body.rev) || body.rev < 0)
      throw inputIssue('rev', 'rev must be a non-negative integer')
    rev = body.rev
  }
  /** Optional bounded timeout ceiling. */
  let timeoutMs: number | undefined
  if (body.timeoutMs !== undefined) {
    if (
      typeof body.timeoutMs !== 'number' ||
      !Number.isSafeInteger(body.timeoutMs) ||
      body.timeoutMs < 1 ||
      body.timeoutMs > MAX_BUILD_TIMEOUT_MS
    )
      throw inputIssue('timeoutMs', 'timeoutMs must be between 1 and 600000')
    timeoutMs = body.timeoutMs
  }
  /** Optional host allowlist. */
  let allowedHosts: readonly string[] | undefined
  if (body.allowedHosts !== undefined) {
    allowedHosts = parseStringArray(body.allowedHosts, 'allowedHosts')
  }
  return {
    ...(rev === undefined ? {} : { rev }),
    ...(timeoutMs === undefined ? {} : { timeoutMs }),
    ...(allowedHosts === undefined ? {} : { allowedHosts })
  }
}

/** Validates one environment name against `ENVIRONMENTS`. */
function parseEnvName(raw: unknown, path: string): IEnvironment {
  if (typeof raw !== 'string' || !ENVIRONMENTS.includes(raw as IEnvironment))
    throw inputIssue(path, 'environment must be dev, staging, or prod')
  return raw as IEnvironment
}

/** Validates a plain string-to-string record. */
function parseStringRecord(value: unknown, path: string): Readonly<Record<string, string>> {
  if (value === undefined) return {}
  if (!isPlainObject(value)) throw inputIssue(path, `${path} must be an object`)
  /** Validated record copy. */
  const out: Record<string, string> = {}
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry !== 'string') throw inputIssue(`${path}.${key}`, 'value must be a string')
    out[key] = entry
  }
  return out
}

/** Validates an array of strings. */
function parseStringArray(value: unknown, path: string): readonly string[] {
  if (value === undefined) return []
  if (!Array.isArray(value)) throw inputIssue(path, `${path} must be an array`)
  /** Validated array copy. */
  const out: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') throw inputIssue(path, `${path} entries must be strings`)
    out.push(item)
  }
  return out
}

/** Validates and normalizes REST or console-command preset creation payloads. */
function parsePresetBody(body: Record<string, unknown>): IParsedPresetInput {
  if (typeof body.id !== 'string' || !isPlatformId(body.id))
    throw inputIssue('id', 'preset id must be a valid platform id')
  if (typeof body.name !== 'string' || body.name.trim() === '')
    throw inputIssue('name', 'preset name is required')
  /** Optional nested shadcn object. */
  const rawShadcn = body.shadcn === undefined ? {} : body.shadcn
  if (!isPlainObject(rawShadcn)) throw inputIssue('shadcn', 'shadcn must be an object')
  /** Resolved shadcn base library. */
  const rawBase = rawShadcn.base ?? body.base ?? 'radix'
  if (typeof rawBase !== 'string' || !(SHADCN_BASES as readonly string[]).includes(rawBase))
    throw inputIssue('shadcn.base', 'base must be radix, base, or aria')
  /** Resolved shadcn style. */
  const style = rawShadcn.style ?? body.style ?? 'radix-nova'
  if (typeof style !== 'string' || style.trim() === '')
    throw inputIssue('shadcn.style', 'style must be a non-empty string')
  /** Resolved base color. */
  const baseColor = rawShadcn.baseColor ?? body.baseColor ?? 'zinc'
  if (typeof baseColor !== 'string' || baseColor.trim() === '')
    throw inputIssue('shadcn.baseColor', 'baseColor must be a non-empty string')
  /** Resolved icon library. */
  const iconLibrary = rawShadcn.iconLibrary ?? body.iconLibrary ?? 'lucide'
  if (typeof iconLibrary !== 'string' || iconLibrary.trim() === '')
    throw inputIssue('shadcn.iconLibrary', 'iconLibrary must be a non-empty string')
  /** Resolved radius token. */
  const radius = rawShadcn.radius ?? body.radius ?? '0.5rem'
  if (typeof radius !== 'string' || radius.trim() === '')
    throw inputIssue('shadcn.radius', 'radius must be a non-empty string')
  /** Optional nested tailwind object. */
  const rawTailwind = body.tailwind === undefined ? {} : body.tailwind
  if (!isPlainObject(rawTailwind)) throw inputIssue('tailwind', 'tailwind must be an object')
  /** Validated tailwind configuration. */
  const tailwind: IPresetTailwindConfig = {
    lightVars: parseStringRecord(rawTailwind.lightVars ?? body.lightVars, 'tailwind.lightVars'),
    darkVars: parseStringRecord(rawTailwind.darkVars ?? body.darkVars, 'tailwind.darkVars'),
    ...(rawTailwind.themeTokens === undefined
      ? {}
      : { themeTokens: parseStringRecord(rawTailwind.themeTokens, 'tailwind.themeTokens') }),
    ...(rawTailwind.plugins === undefined
      ? {}
      : { plugins: parseStringArray(rawTailwind.plugins, 'tailwind.plugins') })
  }
  /** Validated shadcn configuration. */
  const shadcn: IPresetShadcnConfig = {
    style,
    base: rawBase as 'radix' | 'base' | 'aria',
    baseColor,
    iconLibrary,
    radius,
    ...(typeof rawShadcn.font === 'string' ? { font: rawShadcn.font } : {}),
    ...(typeof rawShadcn.menuColor === 'string' ? { menuColor: rawShadcn.menuColor } : {}),
    ...(typeof rawShadcn.menuAccent === 'string' ? { menuAccent: rawShadcn.menuAccent } : {}),
    ...(typeof rawShadcn.rtl === 'boolean' ? { rtl: rawShadcn.rtl } : {})
  }
  return {
    id: body.id,
    name: body.name.trim(),
    shadcn,
    tailwind,
    components: parseStringArray(body.components, 'components'),
    defaultPlugins: parseStringArray(body.defaultPlugins, 'defaultPlugins')
  }
}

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
  /** Unified 25-kind Material Management Center service. */
  readonly #materialCenter = new MaterialCenterService()
  /** Persisted three-tier governance asset service. */
  readonly #governance = new GovernanceService()
  /** Short-lived single-use CLI link authorization code service. */
  readonly #linkCodes = new LinkCodeService()

  /** Binds the collaborators. */
  constructor(options: IProjectBytesOptions) {
    this.#options = options
    this.#delivery = new DeliveryBuildService(options.store)
    this.#presets = new PresetService(options.store)
    this.#libraries = new LibraryService(options.store)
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
      projectCopy: (c) => this.#projectCopy(c),
      buildsList: (c) => this.#buildsList(c),
      buildCreate: (c) => this.#buildCreate(c),
      envPublish: (c) => this.#envPublish(c),
      envPutPublish: (c) => this.#envPutPublish(c),
      envPromote: (c) => this.#envPromote(c),
      envRollback: (c) => this.#envRollback(c),
      envArtifactRead: (c) => this.#envArtifactRead(c),
      libraryCreate: (c) => this.#libraryCreate(c),
      libraryRead: (c) => this.#libraryRead(c),
      presetList: (c) => this.#presetList(c, false),
      presetCreate: (c) => this.#presetCreate(c, false),
      presetListCmd: (c) => this.#presetList(c, true),
      presetCreateCmd: (c) => this.#presetCreate(c, true),
      deliveryListBuildsCmd: (c) => this.#deliveryListBuildsCmd(c),
      auditListTenantCmd: (c) => this.#auditListTenantCmd(c),
      governanceListCmd: (c) => this.#governanceList(c),
      governanceUpsertCmd: (c) => this.#governanceUpsert(c),
      governanceShipCmd: (c) => this.#governanceShip(c),
      governanceDeleteCmd: (c) => this.#governanceDelete(c),
      governanceSyncCmd: (c) => this.#governanceSync(c),
      projectApplyScaffoldCmd: (c) => this.#projectApplyScaffold(c),
      linkMintCodeCmd: (c) => this.#linkMintCode(c),
      linkRedeem: (c) => this.#linkRedeem(c)
    }
  }

  /** Enforces the per-credential write rate limit for mutating delivery routes. */
  #admitWrite(context: IByteContext): void {
    if (
      context.principal.credentialHash !== undefined &&
      !this.#options.limiter.admit(
        context.principal.credentialHash,
        WRITE_LIMIT_PER_MINUTE,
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
    this.#admitWrite(context)
    /** Validated push payload. */
    const parsed = parseTreePushBody(await readJsonObject(context.request))
    /** Project reference and key prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Committed push result. */
    const pushed = await this.#options.queue.run([prefix], () =>
      this.#putTreeInTx(context, ref, prefix, parsed)
    )
    return ok(pushed)
  }

  /** Runs project-active check, tenant-library permission check, `putTree`, and audit in one tx. */
  #putTreeInTx(
    context: IByteContext,
    ref: IProjectRef,
    prefix: string,
    parsed: IParsedTreePush
  ): Promise<{
    readonly rev: number
    readonly changed: readonly string[]
    readonly deleted: readonly string[]
  }> {
    return this.#options.store.transaction(async (tx) => {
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
      /** Committed push result. */
      const result = await this.#tree.putTree(tx, prefix, {
        base: parsed.base,
        changes: parsed.changes,
        deletes: parsed.deletes,
        actor: context.principal.actor,
        now
      })
      /** Audited file targets recorded without source contents. */
      const targets: IAuditTarget[] = []
      for (const path of result.changed) targets.push({ module: path })
      for (const path of result.deleted) targets.push({ module: path })
      /** Resolved author identity for audit trail. */
      const author = authorOf(context.principal)
      await this.#options.audit.append(tx, ref, {
        at: now,
        principal: author.id,
        actor: context.principal.actor,
        authorKind: author.kind,
        command: 'tree.push',
        action: 'upload',
        targets,
        outcome: 'ok',
        ...(context.principal.credential === undefined
          ? {}
          : { credential: context.principal.credential })
      })
      return result
    })
  }

  /** `POST …/copy`: atomically copies a project into a writable target workspace. */
  async #projectCopy(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Source project reference. */
    const source = refOf(context)
    /** Validated destination project descriptor. */
    const target = parseCopyBody(await readJsonObject(context.request), source)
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

  /** `GET …/builds`: lists recorded builds and environment pointers for one project. */
  async #buildsList(context: IByteContext): Promise<Response> {
    /** Project reference. */
    const ref = refOf(context)
    /** Build records and current environment delivery state. */
    const [builds, envState] = await Promise.all([
      this.#delivery.listBuilds(ref),
      this.#delivery.getEnvState(ref)
    ])
    return ok({ builds, envs: envState.pointers, publicRead: envState.publicRead })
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
    /** Build records and current environment delivery state. */
    const [builds, envState] = await Promise.all([
      this.#delivery.listBuilds(ref),
      this.#delivery.getEnvState(ref)
    ])
    /** Shared response payload returned both at top level and under `output`. */
    const data = { builds, envs: envState.pointers, publicRead: envState.publicRead }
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
    /** Paginated audit trail response. */
    const page = await this.#options.audit.list(this.#options.store.kv, tenant, filter, {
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

  /** `GET /t/:t/presets` and `POST /t/:t/cmd/preset.list`: lists tenant-visible presets. */
  async #presetList(context: IByteContext, asCommand: boolean): Promise<Response> {
    if (asCommand) await readJsonObject(context.request, true)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Visible platform and tenant presets. */
    const presets = await this.#presets.list(tenant)
    return asCommand ? ok({ output: { presets }, presets }) : ok({ presets })
  }

  /** `POST /t/:t/presets` and `POST /t/:t/cmd/preset.create`: creates one tenant preset. */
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
        scope: { level: 'tenant', tenant },
        updatedAt: context.now()
      })
    )
    return asCommand ? ok({ output: { preset }, preset }) : ok({ preset })
  }

  /** Parses a governance scope value, defaulting to `'org'`. */
  #parseGovScope(raw: unknown): GovernanceScope {
    if (raw === 'workspace' || raw === 'project' || raw === 'org') return raw
    return GovernanceScope.org
  }

  /** Enforces scope-appropriate RBAC before any governance write (`upsert`, `ship`, `delete`). */
  async #authorizeGovWrite(
    context: IByteContext,
    tenant: string,
    scope: GovernanceScope,
    workspace: string | undefined,
    project: string | undefined
  ): Promise<void> {
    if (scope === 'org') {
      /** Org-scoped governance mutations require tenant admin role. */
      const allowed = await this.#options.gate.check(
        this.#options.store.kv,
        context.principal,
        { kind: 'tenant', role: 'admin' },
        { level: 'tenant', tenant, command: 'governanceWrite' },
        {}
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
      return
    }
    /** Trimmed workspace id required for workspace and project scopes. */
    const ws = workspace?.trim() ?? ''
    if (ws.length === 0) throw inputIssue('workspace', `workspace is required for ${scope} scope`)
    if (scope === 'workspace') {
      /** Workspace-scoped governance mutations require workspace write access. */
      const allowed = await this.#options.gate.check(
        this.#options.store.kv,
        context.principal,
        { kind: 'workspace', access: 'write' },
        { level: 'workspace', tenant, workspace: ws, command: 'governanceWrite' },
        {}
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
      return
    }
    /** Trimmed project id required for project scope. */
    const proj = project?.trim() ?? ''
    if (proj.length === 0) throw inputIssue('project', 'project is required for project scope')
    /** Project-scoped governance mutations require project write access. */
    const allowed = await this.#options.gate.check(
      this.#options.store.kv,
      context.principal,
      { kind: 'project', access: 'write' },
      { level: 'workspace', tenant, workspace: ws, command: 'governanceWrite' },
      { project: proj }
    )
    if (!allowed.ok) throw new CatalogFailure(allowed.code)
  }

  /** `POST /t/:t/cmd/governance.list`: lists persisted three-tier governance assets. */
  async #governanceList(context: IByteContext): Promise<Response> {
    await readJsonObject(context.request, true)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Persisted governance records. */
    const items = await this.#governance.list(this.#options.store.kv, tenant)
    return ok({ output: { items }, items })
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
      throw inputIssue(`${fieldPrefix}source`, 'defineXXX TypeScript source is required')
    }
    return {
      id: item.id,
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
   * `POST /t/:t/cmd/governance.upsert`: validates `defineXXX` source and persists either a single
   * asset (`{ id, scope, source, ... }`) or an atomic batch (`{ items: [...] }`).
   */
  async #governanceUpsert(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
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
        /** Validated batch item. */
        const item = this.#parseGovUpsertItem(payload.items[i], `items[${i}].`)
        parsed.push(item)
        /** Deduplication key for target scope RBAC check. */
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
      const saved = await this.#options.queue.run([StoreKey.tenant.scope(tenant)], () =>
        this.#options.store.transaction(async (tx) => {
          /** Persisted records collected inside the transaction. */
          const records: Awaited<ReturnType<GovernanceService['upsert']>>[] = []
          for (const item of parsed) {
            records.push(
              await this.#governance.upsert(tx, tenant, item, context.principal.actor, now)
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
    const asset = await this.#options.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#governance.upsert(
        this.#options.store.kv,
        tenant,
        item,
        context.principal.actor,
        context.now()
      )
    )
    return ok({ output: { asset }, asset })
  }

  /** `POST /t/:t/cmd/governance.ship`: bumps version and ships one governance asset. */
  async #governanceShip(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Command input payload. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    /** Normalized target governance scope and qualifiers. */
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
    /** Validated semver bump mode. */
    const bump =
      payload.bump === 'major' || payload.bump === 'minor' || payload.bump === 'patch'
        ? payload.bump
        : 'patch'
    /** Validated release channel. */
    const channel = payload.channel === 'prod' ? 'prod' : 'staging'
    /** Updated shipped governance asset record. */
    const asset = await this.#options.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#governance.ship(
        this.#options.store.kv,
        tenant,
        {
          id: payload.id as string,
          kind: payload.kind as string,
          scope,
          ...(workspace !== undefined ? { workspace } : {}),
          ...(project !== undefined ? { project } : {}),
          bump,
          channel,
          ...(typeof payload.name === 'string' ? { name: payload.name } : {}),
          ...(typeof payload.fallbackVersion === 'string'
            ? { fallbackVersion: payload.fallbackVersion }
            : {})
        },
        context.principal.actor,
        context.now()
      )
    )
    return ok({ output: { asset }, asset })
  }

  /** `POST /t/:t/cmd/governance.delete`: deletes one persisted governance asset. */
  async #governanceDelete(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Tenant id. */
    const tenant = context.params.tenant as string
    /** Command input payload. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    /** Normalized target governance scope and qualifiers. */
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
    /** Deletion result. */
    const result = await this.#options.queue.run([StoreKey.tenant.scope(tenant)], () =>
      this.#governance.remove(this.#options.store.kv, tenant, {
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
   * `POST /t/:t/w/:w/p/:p/cmd/governance.sync`: computes upstream governance diff against the
   * current project tree and optionally commits added/updated files when `apply === true`.
   */
  async #governanceSync(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Target project reference and KV prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    /** Unwrapped command payload (`{ apply?: boolean }`). */
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    const apply = payload.apply === true
    /** UTF-8 encoder for asset source comparison and tree writes. */
    const encoder = new TextEncoder()
    /** Run read + optional commit inside the project scope queue for consistency. */
    const summary = await this.#options.queue.run([prefix], async () => {
      const head = await this.#tree.readHead(this.#options.store.kv, prefix)
      const resolved = await this.#governance.resolveProjectFiles(
        this.#options.store.kv,
        ref.tenant,
        ref.workspace,
        ref.project
      )
      const added: string[] = []
      const updated: string[] = []
      const upToDate: string[] = []
      const changes: ITreeChangeInput[] = []
      for (const item of resolved) {
        const bytes = encoder.encode(`${item.asset.source.trimEnd()}\n`)
        const nextHash = sha256Bytes(bytes)
        const existing = head.files[item.path]
        if (existing === undefined) {
          added.push(item.path)
          changes.push({ path: item.path, bytes })
        } else if (existing.hash !== nextHash) {
          updated.push(item.path)
          changes.push({ path: item.path, bytes })
        } else {
          upToDate.push(item.path)
        }
      }
      if (!apply || changes.length === 0) {
        return { applied: false, rev: head.rev, added, updated, upToDate }
      }
      const pushed = await this.#options.store.transaction((tx) =>
        this.#tree.putTree(tx, prefix, {
          base: head.rev,
          changes,
          actor: context.principal.actor,
          now: context.now(),
          reason: 'governance.sync'
        })
      )
      return { applied: true, rev: pushed.rev, added, updated, upToDate }
    })
    return ok({ output: summary, ...summary })
  }

  /**
   * `POST /t/:t/w/:w/p/:p/cmd/project.applyScaffold`: derives and commits customized
   * `package.json`, `themes/token.css`, and `themes/<entryCss>` preserving Org locked overrides.
   */
  async #projectApplyScaffold(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Target project reference and KV prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    /** Unwrapped scaffold options payload. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request, true))
    const rawTheme =
      payload.themeStrategy !== null && typeof payload.themeStrategy === 'object'
        ? (payload.themeStrategy as Record<string, unknown>)
        : undefined
    const scaffoldInput: IProjectScaffoldInput = {
      ...(typeof payload.presetId === 'string' ? { presetId: payload.presetId } : {}),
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
        : {})
    }
    /** Derived scaffold files (`package.json`, `themes/token.css`, `themes/<entryCss>`). */
    let changes: ReturnType<typeof buildScaffoldTreeChanges>
    try {
      changes = buildScaffoldTreeChanges(ref, scaffoldInput)
    } catch (error) {
      /** Structured error code emitted by host preset derivation when a locked Org rule is violated. */
      const hostCode =
        error !== null && typeof error === 'object' && 'code' in error
          ? (error as { code?: unknown }).code
          : undefined
      if (hostCode === 'PRESET_OVERRIDE_LOCKED') {
        throw new CatalogFailure(Code.ruleLocked, { cause: error })
      }
      throw error
    }
    const files = changes.map((c) => c.path)
    /** Commit into project tree under scope queue. */
    const pushed = await this.#options.queue.run([prefix], async () => {
      const head = await this.#tree.readHead(this.#options.store.kv, prefix)
      return this.#options.store.transaction((tx) =>
        this.#tree.putTree(tx, prefix, {
          base: head.rev,
          changes,
          actor: context.principal.actor,
          now: context.now(),
          reason: 'project.applyScaffold'
        })
      )
    })
    return ok({ output: { rev: pushed.rev, files }, rev: pushed.rev, files })
  }

  /** `POST /t/:t/w/:w/p/:p/cmd/link.mintCode`: mints a 5-minute one-time CLI link code. */
  async #linkMintCode(context: IByteContext): Promise<Response> {
    this.#admitWrite(context)
    /** Target project reference and KV prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    await this.#assertProjectActive(this.#options.store.kv, prefix)
    await readJsonObject(context.request, true)
    /** Minted one-time code, expiry, and copyable CLI command. */
    const minted = await this.#linkCodes.mint(
      this.#options.store.kv,
      ref,
      context.principal.actor,
      this.#options.clock()
    )
    return ok({ output: minted, ...minted })
  }

  /** `POST /link/redeem`: publicly redeems a one-time CLI link code once. */
  async #linkRedeem(context: IByteContext): Promise<Response> {
    /** Request body carrying `{ code }`. */
    const payload = unwrapCommandPayload(await readJsonObject(context.request))
    if (typeof payload.code !== 'string' || payload.code.trim().length === 0) {
      throw inputIssue('code', 'link code is required')
    }
    /** Redeemed org/workspace/project binding. */
    const redeemed = await this.#options.store.transaction((tx) =>
      this.#linkCodes.redeem(tx, payload.code as string, this.#options.clock())
    )
    return ok({ output: redeemed, ...redeemed })
  }
}
