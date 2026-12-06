/**
 * Idempotent Demo tenant seeder (`partom demo seed` and `part-service serve --dev --seed-demo`).
 *
 * Pushes all 5 playground projects (`acme/product-admin`, `acme/orders-app`, `acme/ui-lib`,
 * `platform/studio`, `platform/presets`) through the real `partom push` (`syncPush`) HTTP delivery
 * path, registers `acme/ui-lib` as a library and `platform/presets` as tenant presets, then runs
 * isolated builds and publishes `dev` for every project. Never writes catalog storage directly.
 */
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, resolve } from 'node:path'
import { TsHeader } from '@migaia/part-contract'
import { extractDefineMetadata } from '@migaia/part-host'
import { ExitCode, flag, type IArgs } from '../args.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'
import { syncPull, syncPush, type IProjectManifest, type ISyncTransport } from '../sync/index.ts'

/** Default credentials of the Demo owner account on local dev servers. */
export const DEMO_OWNER = {
  email: 'demo@tianshu.local',
  displayName: 'Tianshu Demo',
  password: 'demo-tianshu-password-2026'
} as const

/**
 * Sample backend address written in the Demo project sources: the Demo back office API of a local
 * service on its default port. Seeding swaps the service part for the seeding service.
 */
const DEMO_BACKEND_DEFAULT = 'http://127.0.0.1:4100/demo/admin'

/** Path of the Demo back office API on a service; the tail of `DEMO_BACKEND_DEFAULT`. */
const DEMO_BACKEND_PATH = '/demo/admin'

/** One playground project specification seeded into the `Demo` tenant. */
export type IDemoProjectSpec = {
  readonly workspace: string
  readonly workspaceTitle: string
  readonly project: string
  readonly title: string
  readonly description: string
  /** Relative path from workspace root to the project source directory. */
  readonly sourceRelDir: string
  readonly isLibrary?: boolean
  readonly isPresets?: boolean
  /**
   * Project files that spell the sample backend address `DEMO_BACKEND_DEFAULT`; seeding rewrites it
   * in these files to the seeding service, so the seeded app requests the service that holds it.
   */
  readonly backendAddressFiles?: readonly string[]
}

/** Canonical 5 playground projects loaded into the `Demo` tenant. */
export const DEMO_PROJECTS: readonly IDemoProjectSpec[] = [
  {
    workspace: 'acme',
    workspaceTitle: 'Acme Commerce',
    project: 'ui-lib',
    title: 'Acme UI Library',
    description: 'Shared reusable Tianshu part library for Acme applications.',
    sourceRelDir: 'examples/ui-lib',
    isLibrary: true
  },
  {
    workspace: 'acme',
    workspaceTitle: 'Acme Commerce',
    project: 'product-admin',
    title: 'Acme Product Admin',
    description: 'Back-office product catalog, SKU matrix, orders, categories, and charts.',
    sourceRelDir: 'examples/product-admin',
    backendAddressFiles: ['helpers/admin-api.ts', 'pages/products.json']
  },
  {
    workspace: 'acme',
    workspaceTitle: 'Acme Commerce',
    project: 'orders-app',
    title: 'Acme Orders App',
    description: 'Fulfillment orders list, status filtering, and derived metrics.',
    sourceRelDir: 'examples/orders-app'
  },
  {
    workspace: 'platform',
    workspaceTitle: 'Tianshu Platform',
    project: 'studio',
    title: 'Tianshu Studio',
    description: 'Visual page and metadata editor built as a Tianshu application.',
    sourceRelDir: 'apps/part-editor/metadata'
  },
  {
    workspace: 'platform',
    workspaceTitle: 'Tianshu Platform',
    project: 'presets',
    title: 'Platform Presets',
    description: 'Versioned project starter presets (ecommerce-admin, minimal-app).',
    sourceRelDir: 'examples/presets',
    isPresets: true
  }
] as const

/** Options accepted by `seedDemoCatalog`. */
export type ISeedDemoOptions = {
  /** Base URL of the running catalog HTTP server (e.g. `http://127.0.0.1:4100`). */
  readonly serviceUrl: string
  /** Console Origin header trusted by the catalog server (defaults to `http://127.0.0.1:5176`). */
  readonly origin?: string
  /** Workspace repository root containing `examples/` and `apps/`. */
  readonly repoRoot?: string
  /** Optional custom `fetch` implementation (defaults to `globalThis.fetch`). */
  readonly fetchImpl?: typeof fetch
}

/** Result returned by `seedDemoCatalog`. */
export type ISeedDemoResult = {
  readonly ok: true
  readonly demoTenantId: string
  readonly workspaces: readonly string[]
  readonly projects: readonly {
    readonly workspace: string
    readonly project: string
    readonly rev: number
    readonly buildId: string
  }[]
  readonly presets: readonly string[]
  readonly governanceAssetsSeeded: number
}

/** Session-authenticated HTTP sync transport targeting one project in the `Demo` tenant. */
class DemoSyncTransport implements ISyncTransport {
  /** Catalog base URL without trailing slash. */
  readonly #baseUrl: string
  /** Demo tenant id. */
  readonly #tenantId: string
  /** Target workspace id. */
  readonly #workspace: string
  /** Target project id. */
  readonly #project: string
  /** Authenticated session token. */
  readonly #session: string
  /** Trusted console Origin header. */
  readonly #origin: string
  /** Fetch implementation. */
  readonly #fetch: typeof fetch

  /** Binds the transport to one Demo project path. */
  constructor(
    baseUrl: string,
    tenantId: string,
    workspace: string,
    project: string,
    session: string,
    origin: string,
    fetchImpl: typeof fetch
  ) {
    this.#baseUrl = baseUrl
    this.#tenantId = tenantId
    this.#workspace = workspace
    this.#project = project
    this.#session = session
    this.#origin = origin
    this.#fetch = fetchImpl
  }

  /** Project base URL `/t/:tenant/w/:workspace/p/:project`. */
  #projectBase(): string {
    return `${this.#baseUrl}/t/${encodeURIComponent(this.#tenantId)}/w/${encodeURIComponent(this.#workspace)}/p/${encodeURIComponent(this.#project)}`
  }

  /** Standard authenticated request headers. */
  #headers(extra: Readonly<Record<string, string>> = {}): Record<string, string> {
    return {
      [TsHeader.authorization]: `Session ${this.#session}`,
      origin: this.#origin,
      ...extra
    }
  }

  async getTree(_project: IProjectManifest, since?: number) {
    /** Query string for incremental pull. */
    const qs = since !== undefined ? `?since=${since}` : ''
    const res = await this.#fetch(`${this.#projectBase()}/tree${qs}`, {
      headers: this.#headers()
    })
    if (!res.ok) {
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed('GET /tree', res.status)
      )
    }
    return (await res.json()) as {
      rev: number
      files: { path: string; hash: string; size: number }[]
      deleted: string[]
    }
  }

  async getBlob(_project: IProjectManifest, hash: string): Promise<Uint8Array> {
    const res = await this.#fetch(`${this.#projectBase()}/tree/blobs/${encodeURIComponent(hash)}`, {
      headers: this.#headers()
    })
    if (!res.ok) {
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`GET blob ${hash}`, res.status)
      )
    }
    return new Uint8Array(await res.arrayBuffer())
  }

  async putTree(
    _project: IProjectManifest,
    input: {
      readonly base: number
      readonly changes: readonly {
        readonly path: string
        readonly hash: string
        readonly bytes: Uint8Array
      }[]
      readonly deletes: readonly string[]
    }
  ) {
    const res = await this.#fetch(`${this.#projectBase()}/tree`, {
      method: 'PUT',
      headers: this.#headers({ 'content-type': 'application/json' }),
      body: JSON.stringify({
        base: input.base,
        changes: input.changes.map((c) => ({
          path: c.path,
          hash: c.hash,
          bytesBase64: Buffer.from(c.bytes).toString('base64')
        })),
        deletes: input.deletes
      })
    })
    if (res.status === 409) {
      const body = (await res.json()) as { currentRev?: number; conflicts?: string[] }
      return {
        ok: false as const,
        code: 'PROJECT_REVISION_CONFLICT' as const,
        currentRev: body.currentRev ?? 0,
        conflicts: body.conflicts ?? []
      }
    }
    if (!res.ok) {
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed('PUT /tree', res.status)
      )
    }
    const body = (await res.json()) as { rev: number; changed: string[]; deleted: string[] }
    return { ok: true as const, ...body }
  }
}

/** Sends one JSON HTTP request and returns status, headers, and parsed JSON body. */
async function callJson(
  fetchImpl: typeof fetch,
  url: string,
  method: 'GET' | 'POST' | 'PUT',
  headers: Readonly<Record<string, string>>,
  body?: unknown
): Promise<{
  readonly status: number
  readonly headers: Headers
  readonly body: Record<string, unknown>
}> {
  const res = await fetchImpl(url, {
    method,
    headers: {
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      ...headers
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) })
  })
  const text = await res.text()
  const parsed = text.trim().length > 0 ? (JSON.parse(text) as Record<string, unknown>) : {}
  return { status: res.status, headers: res.headers, body: parsed }
}

/** Signs up or logs in the Demo owner account and returns its active session token. */
async function ensureDemoSession(
  fetchImpl: typeof fetch,
  baseUrl: string,
  origin: string
): Promise<string> {
  const signup = await callJson(
    fetchImpl,
    `${baseUrl}/cmd/auth.signup`,
    'POST',
    { origin },
    { input: DEMO_OWNER }
  )
  const signupToken = signup.headers.get(TsHeader.sessionSet)
  if (signup.status === 200 && typeof signupToken === 'string' && signupToken.length > 0) {
    return signupToken
  }
  const login = await callJson(
    fetchImpl,
    `${baseUrl}/cmd/auth.login`,
    'POST',
    { origin },
    { input: { email: DEMO_OWNER.email, password: DEMO_OWNER.password } }
  )
  const loginToken = login.headers.get(TsHeader.sessionSet)
  if (login.status !== 200 || typeof loginToken !== 'string' || loginToken.length === 0) {
    throw createPartCliError(
      PartCliErrorCode.syncRequestFailed,
      PartCliText.syncRequestFailed('auth.login (demo)', login.status)
    )
  }
  return loginToken
}

/** Finds or creates the `Demo` team tenant and returns its tenant id. */
async function ensureDemoTenant(
  fetchImpl: typeof fetch,
  baseUrl: string,
  authHeaders: Readonly<Record<string, string>>
): Promise<string> {
  const me = await callJson(fetchImpl, `${baseUrl}/cmd/auth.me`, 'POST', authHeaders, { input: {} })
  const output = (me.body.output ?? {}) as {
    readonly tenants?: readonly {
      readonly id: string
      readonly name: string
      readonly personal: boolean
    }[]
  }
  const existing = (output.tenants ?? []).find((t) => !t.personal && t.name === 'Demo')
  if (existing !== undefined) return existing.id
  const created = await callJson(
    fetchImpl,
    `${baseUrl}/cmd/org.createTenant`,
    'POST',
    authHeaders,
    { input: { idempotencyKey: 'demo-seed-tenant', name: 'Demo' } }
  )
  if (created.status !== 200) {
    throw createPartCliError(
      PartCliErrorCode.syncRequestFailed,
      PartCliText.syncRequestFailed('org.createTenant (Demo)', created.status)
    )
  }
  return (created.body.output as { readonly tenant: { readonly id: string } }).tenant.id
}

/** Registers tenant presets from `examples/presets/*.preset.json` idempotently. */
async function registerDemoPresets(
  fetchImpl: typeof fetch,
  baseUrl: string,
  demoTenantId: string,
  presetsDir: string,
  authHeaders: Readonly<Record<string, string>>
): Promise<readonly string[]> {
  /** Preset file names shipped in `examples/presets/`. */
  const presetFiles = ['ecommerce-admin.preset.json', 'minimal-app.preset.json'] as const
  /** Registered preset ids. */
  const registered: string[] = []
  for (const fileName of presetFiles) {
    const abs = join(presetsDir, fileName)
    if (!existsSync(abs)) continue
    const spec = JSON.parse(readFileSync(abs, 'utf8')) as {
      readonly id: string
      readonly name: string
      readonly blocks?: {
        readonly shadcn?: {
          readonly style?: string
          readonly baseColor?: string
          readonly iconLibrary?: string
        }
        readonly partConfig?: { readonly plugins?: readonly string[] }
      }
    }
    const res = await callJson(
      fetchImpl,
      `${baseUrl}/t/${encodeURIComponent(demoTenantId)}/presets`,
      'POST',
      authHeaders,
      {
        id: spec.id,
        name: spec.name,
        shadcn: {
          base: 'radix',
          style: spec.blocks?.shadcn?.style ?? 'new-york',
          baseColor: spec.blocks?.shadcn?.baseColor ?? 'neutral',
          iconLibrary: spec.blocks?.shadcn?.iconLibrary ?? 'lucide',
          radius: '0.375rem'
        },
        tailwind: { lightVars: {}, darkVars: {} },
        components: ['button', 'input', 'table', 'dialog'],
        defaultPlugins: spec.blocks?.partConfig?.plugins ?? ['shadcn', 'router']
      }
    )
    if (res.status === 200 || res.status === 409) registered.push(spec.id)
  }
  return registered
}

/** Directory names skipped when staging a demo project into a temporary sync directory. */
const STAGE_SKIP_DIRS: ReadonlySet<string> = new Set([
  '.git',
  '.generated',
  '.partom-sync',
  '.partom-tmp',
  'node_modules',
  'dist'
])

/** Filter callback for `cpSync` excluding transient and build-output directories. */
function shouldCopyStageEntry(src: string): boolean {
  return !STAGE_SKIP_DIRS.has(basename(src))
}

/** Rewrites the sample backend address in the staged `files` to the service at `baseUrl`. */
function pointAtService(stageDir: string, files: readonly string[], baseUrl: string): void {
  for (const file of files) {
    /** Staged file. */
    const path = join(stageDir, file)
    writeFileSync(
      path,
      readFileSync(path, 'utf8').replaceAll(DEMO_BACKEND_DEFAULT, `${baseUrl}${DEMO_BACKEND_PATH}`)
    )
  }
}

/**
 * Stages a demo project into a temporary directory (so the repository working tree stays clean),
 * pulls existing remote sync state for idempotency, copies the current source files, and pushes
 * changes via real `partom push` (`syncPush`).
 */
async function pushDemoProjectViaSync(
  repoRoot: string,
  projectDir: string,
  projectName: string,
  transport: DemoSyncTransport,
  backend: { readonly files: readonly string[]; readonly baseUrl: string }
): Promise<{ readonly rev: number; readonly changed: readonly string[] }> {
  /** Temporary staging root holding the project dir and sibling `ui-lib` for relative library refs. */
  const stageRoot = mkdtempSync(join(tmpdir(), 'partom-demo-seed-'))
  /** Staged project directory inside `stageRoot`. */
  const stageDir = join(stageRoot, projectName)
  try {
    if (projectName !== 'ui-lib') {
      const uiLibSource = resolve(repoRoot, 'examples/ui-lib')
      if (existsSync(uiLibSource)) {
        cpSync(uiLibSource, join(stageRoot, 'ui-lib'), {
          recursive: true,
          filter: shouldCopyStageEntry
        })
      }
    }
    cpSync(projectDir, stageDir, { recursive: true, filter: shouldCopyStageEntry })
    pointAtService(stageDir, backend.files, backend.baseUrl)
    const remote = await transport.getTree({
      org: 'demo',
      project: projectName
    })
    if (remote.rev > 0) {
      await syncPull({ cwd: stageDir, transport })
      cpSync(projectDir, stageDir, {
        recursive: true,
        force: true,
        filter: shouldCopyStageEntry
      })
      pointAtService(stageDir, backend.files, backend.baseUrl)
    }
    const dry = await syncPush({ cwd: stageDir, transport, dryRun: true })
    if (!dry.ok) {
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`syncPush ${projectName} (${dry.reason})`, 422)
      )
    }
    if (dry.changed.length === 0 && dry.deleted.length === 0 && remote.rev > 0) {
      return { rev: remote.rev, changed: [] }
    }
    const pushed = await syncPush({ cwd: stageDir, transport })
    if (!pushed.ok) {
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`syncPush ${projectName} (${pushed.reason})`, 422)
      )
    }
    return { rev: pushed.rev, changed: pushed.changed }
  } finally {
    rmSync(stageRoot, { recursive: true, force: true })
  }
}

/**
 * Seeds the `Demo` tenant with all 5 playground projects via `partom push` (`syncPush`), builds
 * each project, and points `dev` at a succeeded build. Safe and idempotent on repeated calls.
 */
export async function seedDemoCatalog(options: ISeedDemoOptions): Promise<ISeedDemoResult> {
  /** Base URL without trailing slash. */
  const baseUrl = options.serviceUrl.replace(/\/$/, '')
  /** Trusted console origin header. */
  const origin = options.origin ?? 'http://127.0.0.1:5176'
  /** Workspace root containing `examples/` and `apps/`. */
  const repoRoot = resolve(options.repoRoot ?? resolve(import.meta.dirname, '../../../..'))
  /** Fetch implementation. */
  const fetchImpl = options.fetchImpl ?? globalThis.fetch

  /** Active Demo owner session token. */
  const session = await ensureDemoSession(fetchImpl, baseUrl, origin)
  /** Authenticated headers for catalog commands and delivery routes. */
  const authHeaders: Readonly<Record<string, string>> = {
    [TsHeader.authorization]: `Session ${session}`,
    origin
  }
  /** Demo team tenant id. */
  const demoTenantId = await ensureDemoTenant(fetchImpl, baseUrl, authHeaders)

  /** Workspaces ensured in this run. */
  const seenWorkspaces = new Set<string>()
  for (const spec of DEMO_PROJECTS) {
    if (seenWorkspaces.has(spec.workspace)) continue
    seenWorkspaces.add(spec.workspace)
    await callJson(
      fetchImpl,
      `${baseUrl}/t/${encodeURIComponent(demoTenantId)}/cmd/org.createWorkspace`,
      'POST',
      authHeaders,
      {
        input: {
          idempotencyKey: `demo-ws-${spec.workspace}`,
          id: spec.workspace,
          title: spec.workspaceTitle
        }
      }
    )
  }

  /** Seeded project summaries. */
  const seededProjects: {
    readonly workspace: string
    readonly project: string
    readonly rev: number
    readonly buildId: string
  }[] = []
  /** Registered preset ids. */
  let presets: readonly string[] = []

  for (const spec of DEMO_PROJECTS) {
    const projectDir = resolve(repoRoot, spec.sourceRelDir)
    if (!existsSync(projectDir)) {
      throw createPartCliError(
        PartCliErrorCode.syncRequestFailed,
        PartCliText.syncRequestFailed(`demo source missing: ${spec.sourceRelDir}`, 404)
      )
    }

    if (spec.isLibrary) {
      const createdLib = await callJson(
        fetchImpl,
        `${baseUrl}/t/${encodeURIComponent(demoTenantId)}/w/${encodeURIComponent(spec.workspace)}/libraries`,
        'POST',
        authHeaders,
        { id: spec.project, scope: 'workspace', title: spec.title }
      )
      if (createdLib.status !== 200 && createdLib.status !== 201 && createdLib.status !== 409) {
        throw createPartCliError(
          PartCliErrorCode.syncRequestFailed,
          PartCliText.syncRequestFailed(
            `POST libraries (${spec.workspace}/${spec.project})`,
            createdLib.status
          )
        )
      }
    } else {
      const createdProj = await callJson(
        fetchImpl,
        `${baseUrl}/t/${encodeURIComponent(demoTenantId)}/w/${encodeURIComponent(spec.workspace)}/cmd/org.createProject`,
        'POST',
        authHeaders,
        {
          input: {
            idempotencyKey: `demo-proj-${spec.workspace}-${spec.project}`,
            id: spec.project,
            title: spec.title,
            description: spec.description
          }
        }
      )
      if (createdProj.status !== 200 && createdProj.status !== 409) {
        throw createPartCliError(
          PartCliErrorCode.syncRequestFailed,
          PartCliText.syncRequestFailed(
            `org.createProject (${spec.workspace}/${spec.project})`,
            createdProj.status
          )
        )
      }
    }

    /** Project delivery base URL. */
    const projBase = `${baseUrl}/t/${encodeURIComponent(demoTenantId)}/w/${encodeURIComponent(spec.workspace)}/p/${encodeURIComponent(spec.project)}`
    const existingTree = await callJson(fetchImpl, `${projBase}/tree`, 'GET', authHeaders)
    const existingRev =
      existingTree.status === 200 && typeof existingTree.body.rev === 'number'
        ? existingTree.body.rev
        : 0
    const existingBuilds = await callJson(fetchImpl, `${projBase}/builds`, 'GET', authHeaders)
    const existingEnvsPre = (existingBuilds.body.envs ?? {}) as Readonly<
      Record<string, { readonly buildId: string }>
    >
    const preBuildId = existingEnvsPre.dev?.buildId
    if (existingRev > 0 && preBuildId !== undefined && !spec.isPresets) {
      seededProjects.push({
        workspace: spec.workspace,
        project: spec.project,
        rev: existingRev,
        buildId: preBuildId
      })
      continue
    }

    // Push through the real `partom push` (`syncPush`) delivery path.
    const transport = new DemoSyncTransport(
      baseUrl,
      demoTenantId,
      spec.workspace,
      spec.project,
      session,
      origin,
      fetchImpl
    )
    const pushed = await pushDemoProjectViaSync(repoRoot, projectDir, spec.project, transport, {
      files: spec.backendAddressFiles ?? [],
      baseUrl
    })

    if (spec.isPresets) {
      presets = await registerDemoPresets(fetchImpl, baseUrl, demoTenantId, projectDir, authHeaders)
    }

    const buildsList = await callJson(fetchImpl, `${projBase}/builds`, 'GET', authHeaders)
    const existingEnvs = (buildsList.body.envs ?? {}) as Readonly<
      Record<string, { readonly buildId: string }>
    >
    let buildId = existingEnvs.dev?.buildId
    if (buildId === undefined || pushed.changed.length > 0) {
      const built = await callJson(fetchImpl, `${projBase}/builds`, 'POST', authHeaders, {})
      if (built.status !== 200) {
        const detail = JSON.stringify(built.body).slice(0, 600)
        throw createPartCliError(
          PartCliErrorCode.syncRequestFailed,
          `${PartCliText.syncRequestFailed(`POST ${spec.project}/builds`, built.status)}: ${detail}`
        )
      }
      buildId = (built.body.build as { readonly id: string }).id
      const published = await callJson(
        fetchImpl,
        `${projBase}/env/dev/publish`,
        'POST',
        authHeaders,
        { buildId }
      )
      if (published.status !== 200) {
        throw createPartCliError(
          PartCliErrorCode.syncRequestFailed,
          PartCliText.syncRequestFailed(`POST ${spec.project}/env/dev/publish`, published.status)
        )
      }
    }
    seededProjects.push({
      workspace: spec.workspace,
      project: spec.project,
      rev: pushed.rev,
      buildId
    })
  }

  /** Register valid `defineXXX` metadata assets into Three-Tier Governance idempotently. */
  const governanceAssetsSeeded = await seedDemoGovernanceAssets(
    fetchImpl,
    baseUrl,
    demoTenantId,
    repoRoot,
    authHeaders
  )

  return {
    ok: true,
    demoTenantId,
    workspaces: [...seenWorkspaces],
    projects: seededProjects,
    presets,
    governanceAssetsSeeded
  }
}

/** Governed metadata subdirectories scanned when registering Demo playground assets. */
const GOVERNANCE_SCAN_DIRS: readonly string[] = [
  'themes',
  'models',
  'stores',
  'derives',
  'contexts',
  'resources',
  'effects',
  'hooks',
  'helpers',
  'parts',
  'layouts',
  'errors',
  'messages'
]

/** Directories whose Acme app assets are promoted to `org` scope in the Demo tenant. */
const ORG_SHARED_DIRS: ReadonlySet<string> = new Set(['themes', 'errors', 'messages'])

/** Recursively collects `.ts`/`.tsx` source files under `dir` into `out` in O(n). */
function collectTsSourceFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) {
      collectTsSourceFiles(full, out)
    } else if (
      entry.isFile() &&
      (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) &&
      !entry.name.endsWith('.d.ts') &&
      !entry.name.endsWith('.test.ts') &&
      !entry.name.endsWith('.test.tsx')
    ) {
      out.push(full)
    }
  }
}

/** Derives a canonical governance asset id from a file path relative to its kind directory. */
function deriveGovernanceAssetId(kindDir: string, absFile: string): string {
  const rel = relative(kindDir, absFile).replace(/\\/g, '/')
  const withoutExt = rel.replace(/\.tsx?$/, '')
  const normalized = withoutExt.endsWith('/index')
    ? withoutExt.slice(0, -'/index'.length)
    : withoutExt
  return normalized.replace(/\//g, '-')
}

/** Determines the Three-Tier Governance scope and qualifiers for a Demo playground asset. */
function resolveDemoGovernanceTarget(
  spec: IDemoProjectSpec,
  dirName: string
): {
  readonly scope: 'org' | 'workspace' | 'project'
  readonly workspace?: string
  readonly project?: string
} {
  if (spec.isLibrary) {
    return { scope: 'workspace', workspace: spec.workspace }
  }
  if (
    spec.workspace === 'acme' &&
    (spec.project === 'product-admin' || spec.project === 'orders-app') &&
    ORG_SHARED_DIRS.has(dirName)
  ) {
    return { scope: 'org' }
  }
  return { scope: 'project', workspace: spec.workspace, project: spec.project }
}

/** One governance asset payload queued for batched `governance.upsert`. */
type ISeedGovernanceItem = {
  readonly id: string
  readonly scope: 'org' | 'workspace' | 'project'
  readonly workspace?: string
  readonly project?: string
  readonly name: string
  readonly source: string
  readonly channel: 'prod'
}

/**
 * Scans all seeded Demo playground projects for valid `defineXXX(...)` TypeScript modules and
 * idempotently registers them via batched `POST /t/:tenant/cmd/governance.upsert` calls grouped by
 * `(scope, workspace, project)`.
 */
async function seedDemoGovernanceAssets(
  fetchImpl: typeof fetch,
  baseUrl: string,
  demoTenantId: string,
  repoRoot: string,
  authHeaders: Readonly<Record<string, string>>
): Promise<number> {
  /** Deduplication set keyed by `scope:workspace:project:kind:id`. */
  const seen = new Set<string>()
  /** Batched asset items grouped by `scope:workspace:project` target key. */
  const groups = new Map<string, ISeedGovernanceItem[]>()
  /** Target governance upsert endpoint. */
  const upsertUrl = `${baseUrl}/t/${encodeURIComponent(demoTenantId)}/cmd/governance.upsert`

  for (const spec of DEMO_PROJECTS) {
    if (spec.isPresets) continue
    const projectDir = resolve(repoRoot, spec.sourceRelDir)
    if (!existsSync(projectDir)) continue

    for (const dirName of GOVERNANCE_SCAN_DIRS) {
      const kindDir = join(projectDir, dirName)
      const files: string[] = []
      collectTsSourceFiles(kindDir, files)
      for (const absFile of files) {
        let source: string
        try {
          source = readFileSync(absFile, 'utf8')
        } catch {
          continue
        }
        const extracted = extractDefineMetadata(source)
        if (!extracted.valid) continue
        const id = deriveGovernanceAssetId(kindDir, absFile)
        if (id === '') continue
        const target = resolveDemoGovernanceTarget(spec, dirName)
        const groupKey = `${target.scope}:${target.workspace ?? ''}:${target.project ?? ''}`
        const dedupKey = `${groupKey}:${extracted.kind}:${id}`
        if (seen.has(dedupKey)) continue
        seen.add(dedupKey)
        const item: ISeedGovernanceItem = {
          id,
          scope: target.scope,
          ...(target.workspace !== undefined ? { workspace: target.workspace } : {}),
          ...(target.project !== undefined ? { project: target.project } : {}),
          name: id,
          source,
          channel: 'prod'
        }
        const bucket = groups.get(groupKey)
        if (bucket !== undefined) bucket.push(item)
        else groups.set(groupKey, [item])
      }
    }
  }

  /** Count of governance assets successfully upserted across all scope batches. */
  let seeded = 0
  for (const items of groups.values()) {
    try {
      const res = await callJson(fetchImpl, upsertUrl, 'POST', authHeaders, {
        input: { items }
      })
      if (res.status === 200) {
        if (typeof res.body.count === 'number') seeded += res.body.count
        else if (Array.isArray(res.body.items)) seeded += res.body.items.length
      }
    } catch {
      /* Non-fatal: individual batch failure never blocks Demo seeding. */
    }
  }
  return seeded
}

/** CLI handler for `partom demo seed [--service <url>] [--origin <url>] [--repo-root <dir>]`. */
export async function demoCommand(args: IArgs): Promise<number> {
  /** Subcommand (`seed`). */
  const sub = args.positional[1]
  if (sub !== 'seed') {
    throw createPartCliError(PartCliErrorCode.usageInvalid, PartCliText.usage)
  }
  const serviceUrl =
    flag(args, '--service') ?? process.env.PARTOM_SERVICE ?? 'http://127.0.0.1:4100'
  const origin = flag(args, '--origin') ?? 'http://127.0.0.1:5176'
  const repoRoot = flag(args, '--repo-root')
  const result = await seedDemoCatalog({
    serviceUrl,
    origin,
    ...(repoRoot === undefined ? {} : { repoRoot })
  })
  console.log(JSON.stringify(result, null, 2))
  return ExitCode.ok
}
