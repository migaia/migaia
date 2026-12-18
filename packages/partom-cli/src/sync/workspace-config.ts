/**
 * Workspace-scoped `.partom/config.{ts,json}` configuration manager and local metadata binding
 * scanner for `@migaia/partom-cli`. Strictly enforces `<workspace>/.partom/config.*`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ExitCode, type IArgs } from '../args.ts'
import { ERROR_SOURCE, PartCliErrorCode } from '../error-code.ts'
import { createPartCliError } from '../errors.ts'
import { hashBytesHex } from './index.ts'

/** Supported serialization formats for `<workspace>/.partom/config.<ext>`. */
export const WorkspaceConfigFormat = {
  ts: 'ts',
  json: 'json'
} as const
export type WorkspaceConfigFormat = keyof typeof WorkspaceConfigFormat

/** Ordered list of allowed workspace config filenames inside `<workspace>/.partom/`. */
const CONFIG_CANDIDATES: readonly {
  readonly format: WorkspaceConfigFormat
  readonly file: string
}[] = [
  { format: 'ts', file: 'config.ts' },
  { format: 'json', file: 'config.json' }
]

/** One linked project entry inside `<workspace>/.partom/config.*`. */
export type ILinkedProjectEntry = {
  readonly projectId: string
  readonly dir: string
  readonly metadataDir: string
  readonly linkedAt: string
}

/** Canonical workspace-scoped `.partom/config.{ts,json}` structure. */
export type IWorkspacePartomConfig = {
  readonly version: 1
  readonly org: {
    readonly id: string
    readonly name?: string
    readonly catalogUrl: string
    readonly consoleOrigin?: string
    readonly editorOrigin?: string
  }
  readonly workspace: { readonly id: string; readonly name?: string }
  readonly user: { readonly id: string; readonly email?: string; readonly credentialRef?: string }
  readonly link: {
    readonly daemonPort?: number
    readonly projects: Readonly<Record<string, ILinkedProjectEntry>>
  }
  readonly sync?: {
    readonly autoCodegen?: boolean
    readonly ignore?: readonly string[]
  }
}

/** Loaded workspace config result with resolved path and format. */
export type ILoadedWorkspaceConfig = {
  readonly format: WorkspaceConfigFormat
  readonly path: string
  readonly config: IWorkspacePartomConfig
}

/** Input options for `linkWorkspaceProject`. */
export type ILinkWorkspaceProjectInput = {
  readonly org: {
    readonly id: string
    readonly name?: string
    readonly catalogUrl: string
    readonly consoleOrigin?: string
    readonly editorOrigin?: string
  }
  readonly workspace: { readonly id: string; readonly name?: string }
  readonly user: { readonly id: string; readonly email?: string; readonly credentialRef?: string }
  readonly projectId: string
  readonly projectDir: string
  readonly metadataDir: string
  readonly format?: WorkspaceConfigFormat
}

/** Local metadata directory binding scan result for one asset kind. */
export type ILinkedMetadataBinding = {
  readonly kind: string
  readonly directory: string
  readonly files: readonly string[]
}

/** Sync status of one local metadata file against `.partom-sync/state.json`. */
export const MetadataSyncState = {
  synced: 'synced',
  localModified: 'local-modified',
  untracked: 'untracked'
} as const
export type MetadataSyncState = (typeof MetadataSyncState)[keyof typeof MetadataSyncState]

/** Per-file sync status comparing local metadata content against `.partom-sync/state.json`. */
export type IMetadataFileSyncStatus = {
  readonly kind: string
  readonly path: string
  readonly status: MetadataSyncState
  readonly localHash: string
  readonly syncedHash?: string
}

/** Coordinates returned when redeeming a one-time `partom link --code` token. */
export type IRedeemedLinkCode = {
  readonly org: string
  readonly workspace: string
  readonly project: string
  readonly consoleOrigin?: string
  readonly editorOrigin?: string
  readonly expiresAt?: string
}

/** Mapping from metadata subdirectory names to governed Tianshu asset kinds. */
const METADATA_DIR_KINDS: readonly { readonly dir: string; readonly kind: string }[] = [
  { dir: 'presets', kind: 'preset' },
  { dir: 'themes', kind: 'theme' },
  { dir: 'styles', kind: 'style' },
  { dir: 'rules', kind: 'rules' },
  { dir: 'assets', kind: 'asset' },
  { dir: 'models', kind: 'model' },
  { dir: 'stores', kind: 'store' },
  { dir: 'derives', kind: 'derive' },
  { dir: 'contexts', kind: 'context' },
  { dir: 'resources', kind: 'resource' },
  { dir: 'effects', kind: 'effect' },
  { dir: 'hooks', kind: 'hook' },
  { dir: 'helpers', kind: 'helper' },
  { dir: 'parts', kind: 'part' },
  { dir: 'layouts', kind: 'layout' },
  { dir: 'fragments', kind: 'fragment' },
  { dir: 'pages', kind: 'page' },
  { dir: 'errors', kind: 'errors' },
  { dir: 'messages', kind: 'messages' },
  { dir: 'plugins', kind: 'plugin' },
  { dir: 'policies', kind: 'policy' }
]

/** Validates that `candidatePath` is strictly `<workspaceRoot>/.partom/config.{ts,json}`. */
export function resolveWorkspaceConfigPath(workspaceRoot: string, candidatePath: string): string {
  const partomDir = resolve(workspaceRoot, '.partom')
  const resolvedCandidate = resolve(candidatePath)
  for (const item of CONFIG_CANDIDATES) {
    if (resolvedCandidate === resolve(partomDir, item.file)) {
      return resolvedCandidate
    }
  }
  throw createPartCliError(
    PartCliErrorCode.invalidWorkspaceConfigPath,
    `Workspace config must reside at <workspace>/.partom/config.{ts,json}, got: ${candidatePath}`
  )
}

/** Writes `<workspace>/.partom/config.{ts,json}` (defaulting to `.ts`) and returns its path. */
export function writeWorkspaceConfig(
  workspaceRoot: string,
  config: IWorkspacePartomConfig,
  format: WorkspaceConfigFormat = 'ts'
): string {
  const partomDir = resolve(workspaceRoot, '.partom')
  mkdirSync(partomDir, { recursive: true })
  const targetPath = resolveWorkspaceConfigPath(workspaceRoot, join(partomDir, `config.${format}`))
  if (format === 'ts') {
    writeFileSync(
      targetPath,
      `export default ${JSON.stringify(config, null, 2)} as const\n`,
      'utf8'
    )
  } else {
    writeFileSync(targetPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  }
  return targetPath
}

/** Loads `<workspace>/.partom/config.{ts,json}`, rejecting ambiguous multiple formats. */
export async function loadWorkspaceConfig(workspaceRoot: string): Promise<ILoadedWorkspaceConfig> {
  const partomDir = resolve(workspaceRoot, '.partom')
  const matches: Array<{ readonly format: WorkspaceConfigFormat; readonly path: string }> = []
  for (const item of CONFIG_CANDIDATES) {
    const candidate = resolve(partomDir, item.file)
    if (existsSync(candidate)) matches.push({ format: item.format, path: candidate })
  }
  if (matches.length === 0) {
    throw createPartCliError(
      PartCliErrorCode.configNotFound,
      `No workspace config found in ${partomDir} (expected config.ts or config.json)`
    )
  }
  if (matches.length > 1) {
    throw createPartCliError(
      PartCliErrorCode.ambiguousWorkspaceConfig,
      `Multiple workspace configs found in ${partomDir}: ${matches.map((m) => m.path).join(', ')}`
    )
  }
  const found = matches[0]!
  if (found.format === 'json') {
    const parsed = JSON.parse(readFileSync(found.path, 'utf8')) as IWorkspacePartomConfig
    return { format: 'json', path: found.path, config: parsed }
  }
  const mod = (await import(`${pathToFileURL(found.path).href}?t=${Date.now()}`)) as {
    readonly default?: IWorkspacePartomConfig
  }
  if (mod.default === undefined || typeof mod.default !== 'object') {
    throw createPartCliError(
      PartCliErrorCode.configInvalid,
      `${found.path} must default-export a workspace config object`
    )
  }
  return { format: 'ts', path: found.path, config: mod.default }
}

/**
 * Resolves allowed browser CORS origins (`consoleOrigin`, `editorOrigin`) from the nearest
 * `<workspace>/.partom/config.{ts,json}` walking upward from `startDir`, plus optional
 * `PARTOM_CONSOLE_ORIGIN` / `PARTOM_EDITOR_ORIGIN` environment overrides.
 */
export async function resolveWorkspaceCorsOrigins(startDir: string): Promise<readonly string[]> {
  const origins = new Set<string>()
  let cur = resolve(startDir)
  for (let depth = 0; depth < 6; depth += 1) {
    try {
      const loaded = await loadWorkspaceConfig(cur)
      if (loaded.config.org.consoleOrigin) origins.add(loaded.config.org.consoleOrigin)
      if (loaded.config.org.editorOrigin) origins.add(loaded.config.org.editorOrigin)
      break
    } catch {
      const parent = dirname(cur)
      if (parent === cur) break
      cur = parent
    }
  }
  if (process.env.PARTOM_CONSOLE_ORIGIN) origins.add(process.env.PARTOM_CONSOLE_ORIGIN)
  if (process.env.PARTOM_EDITOR_ORIGIN) origins.add(process.env.PARTOM_EDITOR_ORIGIN)
  return [...origins]
}

/** Links a project directory into `<workspace>/.partom/config.{ts,json}`, preserving existing links. */
export async function linkWorkspaceProject(
  workspaceRoot: string,
  input: ILinkWorkspaceProjectInput
): Promise<{ readonly configPath: string; readonly config: IWorkspacePartomConfig }> {
  let existingProjects: Readonly<Record<string, ILinkedProjectEntry>> = {}
  let prevConsoleOrigin: string | undefined
  let prevEditorOrigin: string | undefined
  let format: WorkspaceConfigFormat = input.format ?? 'ts'
  try {
    const prev = await loadWorkspaceConfig(workspaceRoot)
    existingProjects = prev.config.link?.projects ?? {}
    prevConsoleOrigin = prev.config.org.consoleOrigin
    prevEditorOrigin = prev.config.org.editorOrigin
    if (input.format === undefined) format = prev.format
  } catch {
    /* First-time link initializes a fresh workspace config. */
  }
  const consoleOrigin = input.org.consoleOrigin ?? prevConsoleOrigin
  const editorOrigin = input.org.editorOrigin ?? prevEditorOrigin
  const nextConfig: IWorkspacePartomConfig = {
    version: 1,
    org: {
      ...input.org,
      ...(consoleOrigin !== undefined ? { consoleOrigin } : {}),
      ...(editorOrigin !== undefined ? { editorOrigin } : {})
    },
    workspace: input.workspace,
    user: input.user,
    link: {
      daemonPort: 5179,
      projects: {
        ...existingProjects,
        [input.projectId]: {
          projectId: input.projectId,
          dir: input.projectDir,
          metadataDir: input.metadataDir,
          linkedAt: new Date().toISOString()
        }
      }
    },
    sync: { autoCodegen: true }
  }
  const configPath = writeWorkspaceConfig(workspaceRoot, nextConfig, format)
  /**
   * Ensure `part.project.json` exists in the linked project directory so `partom pull/push/doctor`
   * work immediately.
   */
  const resolvedProjectDir = resolve(workspaceRoot, input.projectDir)
  const manifestPath = join(resolvedProjectDir, 'part.project.json')
  if (!existsSync(manifestPath)) {
    mkdirSync(resolvedProjectDir, { recursive: true })
    writeFileSync(
      manifestPath,
      `${JSON.stringify(
        {
          org: input.org.id,
          workspace: input.workspace.id,
          project: input.projectId
        },
        null,
        2
      )}\n`,
      'utf8'
    )
  }
  return { configPath, config: nextConfig }
}

/** Recursively collects relative file paths under `dir` into `out` in O(n). */
function collectRelativeFiles(baseDir: string, currentDir: string, out: string[]): void {
  if (!existsSync(currentDir)) return
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    const full = join(currentDir, entry.name)
    if (entry.isDirectory()) {
      collectRelativeFiles(baseDir, full, out)
    } else if (entry.isFile()) {
      out.push(relative(baseDir, full).replace(/\\/g, '/'))
    }
  }
}

/** Scans a linked project's metadata directory and maps all 19 governed kinds to local files. */
export function scanLinkedMetadataBindings(
  workspaceRoot: string,
  metadataDir: string
): readonly ILinkedMetadataBinding[] {
  const absMeta = resolve(workspaceRoot, metadataDir)
  const results: ILinkedMetadataBinding[] = []
  for (const spec of METADATA_DIR_KINDS) {
    const files: string[] = []
    collectRelativeFiles(absMeta, join(absMeta, spec.dir), files)
    if (files.length > 0) {
      results.push({ kind: spec.kind, directory: spec.dir, files })
    }
  }
  return results
}

/**
 * Resolves the effective metadata scan directory: uses `metadataDir` when it exists on disk,
 * otherwise falls back to `projectDir` (e.g. `.` when `partom pull` writes kind dirs at root).
 */
function resolveEffectiveMetadataDir(
  workspaceRoot: string,
  metadataDir: string,
  projectDir: string
): string {
  return existsSync(resolve(workspaceRoot, metadataDir)) ? metadataDir : projectDir
}

/** Reads `.partom-sync/state.json` from the nearest project/workspace root if present. */
function loadSyncedFileHashes(
  workspaceRoot: string,
  absMeta: string
): { readonly stateRoot: string; readonly hashes: ReadonlyMap<string, string> } {
  /** Candidate directories where `.partom-sync/state.json` may live. */
  const candidates = [absMeta, resolve(workspaceRoot), dirname(absMeta)]
  for (const root of candidates) {
    const statePath = join(root, '.partom-sync', 'state.json')
    if (!existsSync(statePath)) continue
    try {
      const parsed = JSON.parse(readFileSync(statePath, 'utf8')) as {
        readonly files?: Readonly<Record<string, { readonly hash?: string }>>
      }
      /** Map of normalized relative file path to synced SHA-256 hex digest. */
      const hashes = new Map<string, string>()
      if (parsed.files !== undefined && typeof parsed.files === 'object') {
        for (const [key, entry] of Object.entries(parsed.files)) {
          if (typeof entry?.hash === 'string') {
            hashes.set(key.replace(/\\/g, '/'), entry.hash)
          }
        }
      }
      return { stateRoot: root, hashes }
    } catch {
      return { stateRoot: root, hashes: new Map() }
    }
  }
  return { stateRoot: resolve(workspaceRoot), hashes: new Map() }
}

/**
 * Computes per-file sync status (`synced`, `local-modified`, or `untracked`) across all 19 governed
 * metadata kinds in O(n) by comparing SHA-256 digests against `.partom-sync/state.json`.
 */
export function computeMetadataSyncStatuses(
  workspaceRoot: string,
  metadataDir: string
): readonly IMetadataFileSyncStatus[] {
  /** Resolved absolute metadata root. */
  const absMeta = resolve(workspaceRoot, metadataDir)
  /** Scanned local metadata bindings across all 19 governed kinds. */
  const bindings = scanLinkedMetadataBindings(workspaceRoot, metadataDir)
  /** Loaded `.partom-sync/state.json` file digest lookup. */
  const { stateRoot, hashes } = loadSyncedFileHashes(workspaceRoot, absMeta)
  /** Accumulated per-file sync status entries. */
  const statuses: IMetadataFileSyncStatus[] = []
  for (const binding of bindings) {
    for (const relFromMeta of binding.files) {
      const absFile = join(absMeta, relFromMeta)
      const relFromState = relative(stateRoot, absFile).replace(/\\/g, '/')
      const localHash = hashBytesHex(readFileSync(absFile))
      const syncedHash = hashes.get(relFromState) ?? hashes.get(relFromMeta)
      const status: MetadataSyncState =
        syncedHash === undefined
          ? MetadataSyncState.untracked
          : syncedHash === localHash
            ? MetadataSyncState.synced
            : MetadataSyncState.localModified
      statuses.push({
        kind: binding.kind,
        path: relFromMeta,
        status,
        localHash,
        ...(syncedHash !== undefined ? { syncedHash } : {})
      })
    }
  }
  return statuses
}

/** Creates a coded CLI error preserving a catalog error code when one was returned. */
function createLinkRedeemError(
  code: string,
  message: string
): Error & {
  readonly source: string
  readonly code: string
} {
  /** Native Error decorated with `(source, code)`. */
  const error = new Error(message) as Error & { source: string; code: string }
  Object.defineProperty(error, 'source', { value: ERROR_SOURCE, enumerable: true })
  Object.defineProperty(error, 'code', { value: code, enumerable: true })
  return error
}

/**
 * Redeems a one-time link code via `POST <serviceUrl>/link/redeem` and returns the bound `{ org,
 * workspace, project }` coordinates. Throws a coded error preserving server error codes.
 */
export async function redeemLinkCode(
  serviceUrl: string,
  code: string,
  fetchImpl: typeof fetch = fetch
): Promise<IRedeemedLinkCode> {
  /** Target redeem endpoint URL. */
  const endpoint = `${serviceUrl.replace(/\/+$/, '')}/link/redeem`
  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ code })
    })
  } catch (err) {
    throw createPartCliError(
      PartCliErrorCode.serviceUnreachable,
      `Failed to reach ${endpoint}: ${err instanceof Error ? err.message : String(err)}`,
      err
    )
  }
  /** Parsed response JSON body, if any. */
  let body: Record<string, unknown> = {}
  try {
    const raw = (await response.json()) as unknown
    if (typeof raw === 'object' && raw !== null) body = raw as Record<string, unknown>
  } catch {
    body = {}
  }
  if (!response.ok || body.ok === false) {
    const nestedError =
      typeof body.error === 'object' && body.error !== null
        ? (body.error as Record<string, unknown>)
        : undefined
    const serverCode =
      typeof body.code === 'string'
        ? body.code
        : typeof nestedError?.code === 'string'
          ? nestedError.code
          : PartCliErrorCode.syncRequestFailed
    const serverMsg =
      typeof body.message === 'string'
        ? body.message
        : typeof nestedError?.message === 'string'
          ? nestedError.message
          : `POST /link/redeem failed with HTTP ${response.status}`
    throw createLinkRedeemError(serverCode, `${serverCode}: ${serverMsg}`)
  }
  const org = typeof body.org === 'string' ? body.org : ''
  const workspace = typeof body.workspace === 'string' ? body.workspace : ''
  const project = typeof body.project === 'string' ? body.project : ''
  if (org === '' || workspace === '' || project === '') {
    throw createPartCliError(
      PartCliErrorCode.syncRequestFailed,
      'POST /link/redeem returned incomplete project coordinates'
    )
  }
  return {
    org,
    workspace,
    project,
    ...(typeof body.consoleOrigin === 'string' && body.consoleOrigin.length > 0
      ? { consoleOrigin: body.consoleOrigin }
      : {}),
    ...(typeof body.editorOrigin === 'string' && body.editorOrigin.length > 0
      ? { editorOrigin: body.editorOrigin }
      : {}),
    ...(typeof body.expiresAt === 'string' ? { expiresAt: body.expiresAt } : {})
  }
}

/** Reads a string flag from parsed CLI args, returning `undefined` when absent or boolean. */
function stringFlag(args: IArgs, flag: string): string | undefined {
  const raw = args.flags.get(flag)
  return typeof raw === 'string' ? raw : undefined
}

/**
 * CLI handler for `partom link (--code <code> | --org <id> --workspace <id> --project <id>) [--dir
 * .] [--metadata ./metadata] [--service <url>] [--format ts|json]`.
 */
export async function linkCommand(args: IArgs, fetchImpl: typeof fetch = fetch): Promise<number> {
  /** Resolved workspace root directory. */
  const workspaceRoot = resolve(stringFlag(args, '--root') ?? process.cwd())
  /** Catalog service base URL. */
  const catalogUrl =
    stringFlag(args, '--service') ?? process.env.PARTOM_SERVICE ?? 'http://127.0.0.1:5173'
  /** Optional one-time link authorization code. */
  const code = stringFlag(args, '--code')
  let orgId = stringFlag(args, '--org') ?? ''
  let wsId = stringFlag(args, '--workspace') ?? ''
  let projectId = stringFlag(args, '--project') ?? ''
  let consoleOrigin = stringFlag(args, '--console-origin')
  let editorOrigin = stringFlag(args, '--editor-origin')

  if (code !== undefined && code.trim() !== '') {
    const redeemed = await redeemLinkCode(catalogUrl, code.trim(), fetchImpl)
    if (orgId !== '' && orgId !== redeemed.org) {
      throw createPartCliError(
        PartCliErrorCode.usageInvalid,
        `--org "${orgId}" does not match redeemed link code org "${redeemed.org}"`
      )
    }
    if (wsId !== '' && wsId !== redeemed.workspace) {
      throw createPartCliError(
        PartCliErrorCode.usageInvalid,
        `--workspace "${wsId}" does not match redeemed link code workspace "${redeemed.workspace}"`
      )
    }
    if (projectId !== '' && projectId !== redeemed.project) {
      throw createPartCliError(
        PartCliErrorCode.usageInvalid,
        `--project "${projectId}" does not match redeemed link code project "${redeemed.project}"`
      )
    }
    orgId = redeemed.org
    wsId = redeemed.workspace
    projectId = redeemed.project
    if (consoleOrigin === undefined && redeemed.consoleOrigin !== undefined) {
      consoleOrigin = redeemed.consoleOrigin
    }
    if (editorOrigin === undefined && redeemed.editorOrigin !== undefined) {
      editorOrigin = redeemed.editorOrigin
    }
  }

  if (orgId === '' || wsId === '' || projectId === '') {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      'Usage: partom link (--code <code> | --org <orgId> --workspace <workspaceId> --project <projectId>) [--dir <dir>] [--metadata <dir>] [--service <url>] [--format ts|json]'
    )
  }
  const rawFmt = stringFlag(args, '--format')
  const format: WorkspaceConfigFormat = rawFmt === 'json' ? 'json' : 'ts'
  const projectDir = stringFlag(args, '--dir') ?? '.'
  const metadataDir = stringFlag(args, '--metadata') ?? join(projectDir, 'metadata')
  const userId = stringFlag(args, '--user') ?? 'local'
  const email = stringFlag(args, '--email')

  const linked = await linkWorkspaceProject(workspaceRoot, {
    org: {
      id: orgId,
      catalogUrl,
      ...(consoleOrigin !== undefined ? { consoleOrigin } : {}),
      ...(editorOrigin !== undefined ? { editorOrigin } : {})
    },
    workspace: { id: wsId },
    user: {
      id: userId,
      credentialRef: 'env:PARTOM_TOKEN',
      ...(email !== undefined ? { email } : {})
    },
    projectId,
    projectDir,
    metadataDir,
    format
  })
  const effectiveMetadataDir = resolveEffectiveMetadataDir(workspaceRoot, metadataDir, projectDir)
  const bindings = scanLinkedMetadataBindings(workspaceRoot, effectiveMetadataDir)
  const syncStatuses = computeMetadataSyncStatuses(workspaceRoot, effectiveMetadataDir)
  console.log(
    JSON.stringify({
      ok: true,
      configPath: linked.configPath,
      org: orgId,
      workspace: wsId,
      project: projectId,
      projectId,
      bindingsCount: bindings.length,
      bindings,
      syncStatuses
    })
  )
  return ExitCode.ok
}

/** One detected drift between `<workspace>/.partom/config.*` and `<project>/part.project.json`. */
export type IManifestDrift = {
  readonly projectId: string
  readonly path: string
  readonly kind: 'missing' | 'invalid' | 'mismatch'
  readonly expected: { readonly org: string; readonly workspace: string; readonly project: string }
  readonly actual?: {
    readonly org?: string
    readonly workspace?: string
    readonly project?: string
  }
}

/**
 * Checks every linked project in `config` against its `part.project.json` identity file and returns
 * any missing, invalid, or mismatched coordinates in O(n).
 */
export function checkProjectManifestDrift(
  workspaceRoot: string,
  config: IWorkspacePartomConfig
): readonly IManifestDrift[] {
  /** Accumulated drift entries across all linked projects. */
  const drifts: IManifestDrift[] = []
  for (const project of Object.values(config.link?.projects ?? {})) {
    const manifestPath = join(resolve(workspaceRoot, project.dir), 'part.project.json')
    const expected = {
      org: config.org.id,
      workspace: config.workspace.id,
      project: project.projectId
    }
    if (!existsSync(manifestPath)) {
      drifts.push({ projectId: project.projectId, path: manifestPath, kind: 'missing', expected })
      continue
    }
    let parsed: Record<string, unknown>
    try {
      const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as unknown
      if (raw === null || typeof raw !== 'object' || Array.isArray(raw)) {
        drifts.push({ projectId: project.projectId, path: manifestPath, kind: 'invalid', expected })
        continue
      }
      parsed = raw as Record<string, unknown>
    } catch {
      drifts.push({ projectId: project.projectId, path: manifestPath, kind: 'invalid', expected })
      continue
    }
    const actual = {
      ...(typeof parsed.org === 'string' ? { org: parsed.org } : {}),
      ...(typeof parsed.workspace === 'string' ? { workspace: parsed.workspace } : {}),
      ...(typeof parsed.project === 'string' ? { project: parsed.project } : {})
    }
    if (
      actual.org !== expected.org ||
      actual.workspace !== expected.workspace ||
      actual.project !== expected.project
    ) {
      drifts.push({
        projectId: project.projectId,
        path: manifestPath,
        kind: 'mismatch',
        expected,
        actual
      })
    }
  }
  return drifts
}

/**
 * CLI handler for `partom status [--root <dir>]`: loads `<workspace>/.partom/config.*`, checks
 * `part.project.json` drift, computes per-file metadata sync statuses for each linked project, and
 * prints JSON.
 */
export async function statusCommand(args: IArgs): Promise<number> {
  /** Resolved workspace root directory. */
  const workspaceRoot = resolve(stringFlag(args, '--root') ?? process.cwd())
  /** Loaded workspace configuration. */
  const loaded = await loadWorkspaceConfig(workspaceRoot)
  /** Linked project entries. */
  const projects = Object.values(loaded.config.link?.projects ?? {})
  /** Detected coordinate drifts between `.partom/config` and `part.project.json`. */
  const manifestDrifts = checkProjectManifestDrift(workspaceRoot, loaded.config)
  /** Aggregated per-file sync statuses across all linked projects. */
  const syncStatuses: Array<IMetadataFileSyncStatus & { readonly projectId: string }> = []
  for (const project of projects) {
    const effectiveMetadataDir = resolveEffectiveMetadataDir(
      workspaceRoot,
      project.metadataDir,
      project.dir
    )
    const projectStatuses = computeMetadataSyncStatuses(workspaceRoot, effectiveMetadataDir)
    for (const item of projectStatuses) {
      syncStatuses.push({ projectId: project.projectId, ...item })
    }
  }
  console.log(
    JSON.stringify({
      ok: manifestDrifts.length === 0,
      workspace: loaded.config.workspace.id,
      configPath: loaded.path,
      projects: projects.map((p) => p.projectId),
      manifestDrifts,
      syncStatuses
    })
  )
  return manifestDrifts.length === 0 ? ExitCode.ok : ExitCode.problems
}
