import {
  collectDefinitions,
  descriptorView,
  hashBytes,
  isModuleName,
  isPlatformId,
  parseSnapshot,
  type IAuditTarget,
  type IPartSnapshot
} from '@migaia/part-contract'
import type { AuditTrail } from './audit.ts'
import { DeliveryBuildService } from './build/index.ts'
import type { IByteContext, IByteHandlers } from './command-http.ts'
import type { IPermissionGate } from './commands/engine.ts'
import { copyProject } from './copy.ts'
import { loadDraft } from './drafts.ts'
import { CatalogFailure, Code, type IAuditScope } from './failure.ts'
import { authorOf } from './history-index.ts'
import type { WorkspaceRecords } from './identity/workspaces.ts'
import { LibraryService } from './libraries.ts'
import {
  PresetService,
  type IPresetShadcnConfig,
  type IPresetTailwindConfig
} from './presets/index.ts'
import { factOf, prefixOf, readState, type IProjectRef } from './project-core.ts'
import { ProjectTreeStore, type ITreeChangeInput } from './project-tree/index.ts'
import type { IManifestFile, IProjectRecord, ISnapshotMeta } from './records.ts'
import type { ScopeQueue } from './scope-queue.ts'
import { putScopedBytes, type CatalogStore, type ICatalogKv } from './store.ts'
import {
  ByteHeader,
  CommandText,
  ENVIRONMENTS,
  StoreKey,
  WRITE_LIMIT_PER_MINUTE,
  type IEnvironment
} from './text.ts'
import type { WriteLimiter } from './tokens.ts'
import { uploadIssues } from './validate.ts'

/** Collaborators of the project byte routes. */
export type IProjectBytesOptions = {
  readonly store: CatalogStore
  readonly audit: AuditTrail
  readonly queue: ScopeQueue
  readonly limiter: WriteLimiter
  readonly gate: IPermissionGate
  readonly clock: () => number
  /** Workspace records for reading ruleSeverity overrides on uploaded snapshots. */
  readonly workspaces?: WorkspaceRecords
  /** Service log for reporting best-effort failure-audit errors. */
  readonly log?: (message: string, fields: Readonly<Record<string, unknown>>) => void
}

/** Kinds of content-addressed uploads; a fixed set of four. */
type IUploadKind = 'module' | 'snapshot' | 'sources' | 'manifest'

/** Project of a byte route. */
function refOf(context: IByteContext): IProjectRef {
  return {
    tenant: context.params.tenant as string,
    workspace: context.params.workspace as string,
    project: context.params.project as string
  }
}

/** Scope queue key matching one audit target scope. */
function auditQueueKey(scope: IAuditScope): string {
  if ('account' in scope) return StoreKey.identity.user(scope.account)
  if (scope.workspace !== undefined && scope.project !== undefined)
    return StoreKey.projectScope(scope.tenant, scope.workspace, scope.project)
  if (scope.workspace !== undefined) return StoreKey.workspaceScope(scope.tenant, scope.workspace)
  return StoreKey.tenant.scope(scope.tenant)
}

/** Distinct asset hashes referenced across all blueprints of an uploaded snapshot. */
function snapshotAssetHashes(snapshot: IPartSnapshot): string[] {
  /** Deduplicated asset hashes referenced in `snapshot`. */
  const hashes = new Set<string>()
  for (const reference of collectDefinitions(
    snapshot.blueprints,
    descriptorView(snapshot.descriptors),
    { located: true }
  ))
    if (reference.kind === 'asset') hashes.add(reference.id)
  return [...hashes]
}

/** `{ ok: true, … }` JSON response. */
function ok(extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ ok: true, ...extra }), {
    headers: { 'content-type': ByteHeader.json }
  })
}

/** SRI value of bytes. */
function sriOf(bytes: Uint8Array): string {
  return `sha384-${Buffer.from(new Bun.CryptoHasher('sha384').update(bytes).digest()).toString('base64')}`
}

/** Module names of a snapshot whose bytes are missing or do not match the reference. */
async function moduleMismatches(
  kv: ICatalogKv,
  prefix: string,
  snapshot: IPartSnapshot
): Promise<string[]> {
  /** Problems. */
  const problems: string[] = []
  for (const module of snapshot.lock.modules) {
    /** File named by the URL. */
    const file = module.url.startsWith('m/') ? module.url.slice(2) : undefined
    /** Stored bytes. */
    const bytes = file === undefined ? null : await kv.bytes(StoreKey.p.module(prefix, file))
    if (
      bytes === null ||
      (await hashBytes(bytes)) !== module.id ||
      sriOf(bytes) !== module.integrity
    )
      problems.push(module.name)
  }
  return problems
}

/** True for a parsed manifest file. */
function isManifestFile(value: unknown): value is IManifestFile {
  /** Candidate. */
  const file = value as Partial<IManifestFile> | null
  return (
    typeof file === 'object' &&
    file !== null &&
    file.format === 1 &&
    typeof file.manifest === 'object' &&
    file.manifest !== null &&
    Array.isArray(file.manifest.definitions) &&
    Array.isArray(file.descriptors)
  )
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
 * Handlers of the project byte routes and delivery/preset HTTP routes: content-addressed uploads
 * (modules, snapshots, sources, descriptor manifests), environment/module/draft reads, project tree
 * sync, atomic copy, isolated builds, environment delivery pointers, and versioned presets.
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
      moduleUpload: (c) => this.#upload(c, 'module'),
      snapshotUpload: (c) => this.#upload(c, 'snapshot'),
      sourcesUpload: (c) => this.#upload(c, 'sources'),
      manifestUpload: (c) => this.#upload(c, 'manifest'),
      envSnapshot: (c) => this.#envSnapshot(c),
      moduleRead: (c) => this.#moduleRead(c),
      draftModuleRead: (c) => this.#draftModuleRead(c),
      draftSourceRead: (c) => this.#draftSourceRead(c),
      treeRead: (c) => this.#treeRead(c),
      treeBlobRead: (c) => this.#treeBlobRead(c),
      treePush: (c) => this.#treePush(c),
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
      deliveryListBuildsCmd: (c) => this.#deliveryListBuildsCmd(c)
    }
  }

  /** Limiter, queue, transaction and audit around one upload. */
  async #upload(context: IByteContext, kind: IUploadKind): Promise<Response> {
    if (
      context.principal.credentialHash !== undefined &&
      !this.#options.limiter.admit(
        context.principal.credentialHash,
        WRITE_LIMIT_PER_MINUTE,
        this.#options.clock()
      )
    )
      throw new CatalogFailure(Code.rateLimited)
    /** Uploaded bytes. */
    const bytes = new Uint8Array(await context.request.arrayBuffer())
    /** Project. */
    const ref = refOf(context)
    try {
      return await this.#options.queue.run([prefixOf(ref)], () =>
        this.#storeInTx(kind, context, bytes)
      )
    } catch (error) {
      if (!(error instanceof CatalogFailure)) throw error
      /** Target audit scope; purged/missing projects fall back to the caller's home tenant. */
      const auditScope: IAuditScope | undefined =
        error.code === Code.scopeNotFound
          ? context.principal.homeTenant === undefined
            ? undefined
            : { tenant: context.principal.homeTenant }
          : ref
      if (auditScope !== undefined) {
        try {
          await this.#options.queue.run([auditQueueKey(auditScope)], () =>
            this.#auditRejectedInTx(context, auditScope, error.code)
          )
        } catch (auditError) {
          this.#options.log?.(CommandText.auditFailed, { kind, error: String(auditError) })
        }
      }
      throw error
    }
  }

  /** Stores one queued upload inside a transaction. */
  #storeInTx(kind: IUploadKind, context: IByteContext, bytes: Uint8Array): Promise<Response> {
    return this.#options.store.transaction((tx) => this.#stored(tx, kind, context, bytes))
  }

  /** Records one rejected upload audit inside a transaction. */
  #auditRejectedInTx(context: IByteContext, auditScope: IAuditScope, code: string): Promise<void> {
    return this.#options.store.transaction((tx) =>
      this.#audited(tx, context, auditScope, [], 'rejected', code)
    )
  }

  /** Writes one upload and its audit record inside the transaction. */
  async #stored(
    tx: ICatalogKv,
    kind: IUploadKind,
    context: IByteContext,
    bytes: Uint8Array
  ): Promise<Response> {
    /**
     * Project record, checked inside the queued transaction so missing/purged or archived/deleted
     * projects reject writes.
     */
    const record = await tx.json<IProjectRecord>(StoreKey.p.record(prefixOf(refOf(context))))
    if (record === undefined) throw new CatalogFailure(Code.scopeNotFound)
    if (factOf(record).state !== 'active') throw new CatalogFailure(Code.projectArchived)
    /** Targets of the upload. */
    const targets =
      kind === 'module'
        ? await this.#module(tx, context, bytes)
        : kind === 'snapshot'
          ? await this.#snapshot(tx, context, bytes)
          : kind === 'sources'
            ? await this.#sources(tx, context, bytes)
            : await this.#manifest(tx, context, bytes)
    await this.#audited(tx, context, refOf(context), targets, 'ok')
    return ok()
  }

  /** Writes one upload audit record into `auditScope`. */
  async #audited(
    tx: ICatalogKv,
    context: IByteContext,
    auditScope: IAuditScope,
    targets: readonly IAuditTarget[],
    outcome: 'ok' | 'rejected',
    code?: string
  ): Promise<void> {
    /** Author. */
    const author = authorOf(context.principal)
    await this.#options.audit.append(tx, auditScope, {
      at: context.now(),
      principal: author.id,
      actor: context.principal.actor,
      authorKind: author.kind,
      action: 'upload',
      targets,
      outcome,
      ...(code === undefined ? {} : { code }),
      ...(context.principal.credential === undefined
        ? {}
        : { credential: context.principal.credential })
    })
  }

  /** `PUT …/m/:file`: module bytes whose hash names the file. */
  async #module(tx: ICatalogKv, context: IByteContext, bytes: Uint8Array): Promise<IAuditTarget[]> {
    /** File. */
    const file = context.params.file as string
    if (`${(await hashBytes(bytes)).slice('sha256-'.length)}.js` !== file)
      throw new CatalogFailure(Code.snapshotMismatch)
    /** Key. */
    const key = StoreKey.p.module(prefixOf(refOf(context)), file)
    if ((await tx.bytes(key)) === null)
      await putScopedBytes(tx, prefixOf(refOf(context)), key, bytes)
    return [{ module: file }]
  }

  /** `PUT …/snapshots/:hash`: checked snapshot bytes, stored once. */
  async #snapshot(
    tx: ICatalogKv,
    context: IByteContext,
    bytes: Uint8Array
  ): Promise<IAuditTarget[]> {
    /** Hash. */
    const hash = context.params.hash as string
    if ((await hashBytes(bytes)) !== hash) throw new CatalogFailure(Code.snapshotMismatch)
    /** Parsed snapshot. */
    let snapshot: IPartSnapshot
    try {
      snapshot = parseSnapshot(bytes)
    } catch (error) {
      throw new CatalogFailure(Code.snapshotRejected, { cause: error })
    }
    /** Project reference and key prefix. */
    const ref = refOf(context)
    const prefix = prefixOf(ref)
    /** Module problems. */
    const mismatches = await moduleMismatches(tx, prefix, snapshot)
    if (mismatches.length > 0)
      throw new CatalogFailure(Code.snapshotMismatch, { extra: { modules: mismatches } })
    /** Workspace ruleSeverity overrides applied to snapshot upload validation. */
    const severities =
      (await this.#options.workspaces?.get(tx, ref.tenant, ref.workspace))?.ruleSeverity ?? {}
    /** Validation issues. */
    const issues = uploadIssues(snapshot, severities)
    if (issues.length > 0) throw new CatalogFailure(Code.snapshotRejected, { extra: { issues } })
    /** Referenced tenant asset hashes preserved across snapshot lifetime. */
    const assets = snapshotAssetHashes(snapshot)
    if ((await tx.bytes(StoreKey.p.snapshot(prefix, hash))) === null) {
      await putScopedBytes(tx, prefix, StoreKey.p.snapshot(prefix, hash), bytes)
      // Uploaded snapshots get a catalog record with asset refs so purges maintain asset refcounts.
      if ((await tx.json(StoreKey.p.snapshotMeta(prefix, hash))) === undefined) {
        await tx.put(StoreKey.p.snapshotMeta(prefix, hash), { assets } satisfies ISnapshotMeta)
        for (const assetHash of assets) {
          /** Counter key. */
          const key = StoreKey.org.assetSnapRef(ref.tenant, assetHash)
          await tx.put(key, ((await tx.json<number>(key)) ?? 0) + 1)
        }
      }
    }
    return snapshot.blueprints.map((blueprint) => ({ blueprint: blueprint.id }))
  }

  /** `PUT …/snapshots/:hash/sources`: module sources of an uploaded snapshot. */
  async #sources(
    tx: ICatalogKv,
    context: IByteContext,
    bytes: Uint8Array
  ): Promise<IAuditTarget[]> {
    /** Prefix and hash. */
    const prefix = prefixOf(refOf(context))
    const hash = context.params.hash as string
    /** Body. */
    let raw: unknown
    try {
      raw = JSON.parse(new TextDecoder().decode(bytes))
    } catch (error) {
      throw new CatalogFailure(Code.requestInvalid, { status: 400, cause: error })
    }
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw))
      throw new CatalogFailure(Code.requestInvalid, { status: 400 })
    /** Parsed body object. */
    const body = raw as { modules?: unknown }
    if (body.modules !== undefined && !Array.isArray(body.modules))
      throw new CatalogFailure(Code.requestInvalid, { status: 400 })
    /** Snapshot bytes. */
    const stored = await tx.bytes(StoreKey.p.snapshot(prefix, hash))
    if (stored === null) throw new CatalogFailure(Code.snapshotUnknown)
    /** Module names of the snapshot. */
    const names = new Set(parseSnapshot(stored).lock.modules.map((module) => module.name))
    /** Raw module entries. */
    const rawEntries = (body.modules ?? []) as unknown[]
    /** Validated entries. */
    const entries: { name: string; source: string }[] = []
    for (const item of rawEntries) {
      if (typeof item !== 'object' || item === null)
        throw new CatalogFailure(Code.requestInvalid, { status: 400 })
      /** Entry fields. */
      const record = item as { name?: unknown; source?: unknown }
      if (typeof record.name !== 'string' || typeof record.source !== 'string')
        throw new CatalogFailure(Code.requestInvalid, { status: 400 })
      if (!isModuleName(record.name) || !names.has(record.name))
        throw new CatalogFailure(Code.snapshotMismatch)
      entries.push({ name: record.name, source: record.source })
    }
    await tx.put(StoreKey.p.sources(prefix, hash), entries)
    return entries.map((entry) => ({ module: entry.name }))
  }

  /** `PUT …/manifests/:hash`: the complete descriptor manifest; becomes the latest one. */
  async #manifest(
    tx: ICatalogKv,
    context: IByteContext,
    bytes: Uint8Array
  ): Promise<IAuditTarget[]> {
    /** Prefix and hash. */
    const prefix = prefixOf(refOf(context))
    const hash = context.params.hash as string
    if ((await hashBytes(bytes)) !== hash) throw new CatalogFailure(Code.snapshotMismatch)
    /** Parsed file. */
    let file: unknown
    try {
      file = JSON.parse(new TextDecoder().decode(bytes))
    } catch (error) {
      throw new CatalogFailure(Code.snapshotRejected, { cause: error })
    }
    if (!isManifestFile(file)) throw new CatalogFailure(Code.snapshotRejected)
    await tx.put(StoreKey.p.manifest(prefix, hash), file)
    await tx.put(StoreKey.p.manifestLatest(prefix), hash)
    return []
  }

  /** `GET …/env/:env/snapshot`: public environments need no credential; others need project read. */
  async #envSnapshot(context: IByteContext): Promise<Response> {
    /** Environment. */
    const env = context.params.env as IEnvironment
    if (!ENVIRONMENTS.includes(env)) throw new CatalogFailure(Code.requestInvalid)
    /** Project. */
    const ref = refOf(context)
    /** Key prefix. */
    const prefix = prefixOf(ref)
    /** Run state. */
    const state = await readState(this.#options.store.kv, prefix)
    if (state.publicRead[env] !== true) {
      if (context.principal.sort === 'none') throw new CatalogFailure(Code.authRequired)
      /** Permission. */
      const allowed = await this.#options.gate.check(
        this.#options.store.kv,
        context.principal,
        { kind: 'project', access: 'read' },
        {
          level: 'workspace',
          tenant: ref.tenant,
          workspace: ref.workspace,
          command: 'envSnapshot'
        },
        { project: ref.project }
      )
      if (!allowed.ok) throw new CatalogFailure(allowed.code)
    } else {
      /** Project record check so soft-deleted or purged projects never serve public snapshots. */
      const project = await this.#options.store.kv.json<IProjectRecord>(StoreKey.p.record(prefix))
      if (project === undefined || factOf(project).state === 'deleted')
        throw new CatalogFailure(Code.scopeNotFound)
    }
    /** Pointer. */
    const pointer = state.envs[env]
    if (pointer === undefined) throw new CatalogFailure(Code.envUnpublished)
    /** Snapshot bytes verified present before replying 200 or 304. */
    const bytes = await this.#options.store.kv.bytes(StoreKey.p.snapshot(prefix, pointer.snapshot))
    if (bytes === null) throw new CatalogFailure(Code.snapshotUnknown, { status: 404 })
    /** Quoted ETag. */
    const etag = `"${pointer.snapshot}"`
    if (context.request.headers.get('if-none-match') === etag)
      return new Response(null, { status: 304, headers: { etag } })
    return new Response(bytes, { headers: { 'content-type': ByteHeader.json, etag } })
  }

  /** `GET …/m/:file`: public immutable module bytes. */
  async #moduleRead(context: IByteContext): Promise<Response> {
    /** Bytes. */
    const bytes = await this.#options.store.kv.bytes(
      StoreKey.p.module(prefixOf(refOf(context)), context.params.file as string)
    )
    if (bytes === null) throw new CatalogFailure(Code.requestInvalid)
    return new Response(bytes, {
      headers: { 'content-type': ByteHeader.javascript, 'cache-control': ByteHeader.immutable }
    })
  }

  /**
   * `GET …/drafts/src/:name`: the stored source of one module of the current draft, as UTF-8 text;
   * a module without a recorded source, or an unknown name, is `404 REQUEST_INVALID`.
   */
  async #draftSourceRead(context: IByteContext): Promise<Response> {
    /** Draft. */
    const draft = await loadDraft(this.#options.store.kv, prefixOf(refOf(context)))
    /** Module. */
    const module = draft.modules.find((entry) => entry.name === context.params.name)
    if (module?.source === undefined) throw new CatalogFailure(Code.requestInvalid)
    return new Response(module.source, { headers: { 'content-type': ByteHeader.text } })
  }

  /** `GET …/drafts/m/:file`: draft module bytes, or the published module of the same file. */
  async #draftModuleRead(context: IByteContext): Promise<Response> {
    /** Prefix and file. */
    const prefix = prefixOf(refOf(context))
    const file = context.params.file as string
    /** Bytes. */
    const bytes =
      (await this.#options.store.kv.bytes(StoreKey.p.draftModule(prefix, file))) ??
      (await this.#options.store.kv.bytes(StoreKey.p.module(prefix, file)))
    if (bytes === null) throw new CatalogFailure(Code.requestInvalid)
    return new Response(bytes, { headers: { 'content-type': ByteHeader.javascript } })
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
    if (bytes === null) throw new CatalogFailure(Code.snapshotUnknown)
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
}
