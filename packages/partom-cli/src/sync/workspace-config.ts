/**
 * Workspace-scoped `.partom/config.{ts,json,yaml}` configuration manager and local metadata binding
 * scanner for `@migaia/partom-cli`. Strictly enforces `<workspace>/.partom/config.*`.
 */
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { ExitCode, type IArgs } from '../args.ts'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError } from '../errors.ts'

/** Supported serialization formats for `<workspace>/.partom/config.<ext>`. */
export const WorkspaceConfigFormat = {
  ts: 'ts',
  json: 'json',
  yaml: 'yaml'
} as const
export type WorkspaceConfigFormat = keyof typeof WorkspaceConfigFormat

/** Ordered list of allowed workspace config filenames inside `<workspace>/.partom/`. */
const CONFIG_CANDIDATES: readonly {
  readonly format: WorkspaceConfigFormat
  readonly file: string
}[] = [
  { format: 'ts', file: 'config.ts' },
  { format: 'json', file: 'config.json' },
  { format: 'yaml', file: 'config.yaml' }
]

/** One linked project entry inside `<workspace>/.partom/config.*`. */
export type ILinkedProjectEntry = {
  readonly projectId: string
  readonly dir: string
  readonly metadataDir: string
  readonly linkedAt: string
}

/** Canonical workspace-scoped `.partom/config.{ts,json,yaml}` structure. */
export type IWorkspacePartomConfig = {
  readonly version: 1
  readonly org: { readonly id: string; readonly name?: string; readonly catalogUrl: string }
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
  readonly org: { readonly id: string; readonly name?: string; readonly catalogUrl: string }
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

/** Mapping from metadata subdirectory names to governed Tianshu asset kinds. */
const METADATA_DIR_KINDS: readonly { readonly dir: string; readonly kind: string }[] = [
  { dir: 'presets', kind: 'preset' },
  { dir: 'themes', kind: 'theme' },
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

/** Validates that `candidatePath` is strictly `<workspaceRoot>/.partom/config.{ts,json,yaml}`. */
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
    `Workspace config must reside at <workspace>/.partom/config.{ts,json,yaml}, got: ${candidatePath}`
  )
}

/** Serializes a plain JSON-compatible value into clean indented YAML. */
function serializeYamlValue(value: unknown, indent: number): string {
  const pad = ' '.repeat(indent)
  if (value === null || value === undefined) return 'null'
  if (typeof value === 'boolean' || typeof value === 'number') return String(value)
  if (typeof value === 'string') return JSON.stringify(value)
  if (Array.isArray(value)) {
    if (value.length === 0) return '[]'
    return value.map((item) => `\n${pad}- ${serializeYamlValue(item, indent + 2)}`).join('')
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(
    ([, v]) => v !== undefined
  )
  if (entries.length === 0) return '{}'
  return entries
    .map(([k, v]) => {
      const rendered = serializeYamlValue(v, indent + 2)
      const isNested =
        typeof v === 'object' && v !== null && !Array.isArray(v) && Object.keys(v).length > 0
      return isNested ? `${pad}${k}:\n${rendered}` : `${pad}${k}: ${rendered}`
    })
    .join('\n')
}

/** Parses scalar tokens produced by `serializeYamlValue`. */
function parseYamlScalar(raw: string): unknown {
  const trimmed = raw.trim()
  if (trimmed === 'true') return true
  if (trimmed === 'false') return false
  if (trimmed === 'null') return null
  if (trimmed === '{}') return {}
  if (trimmed === '[]') return []
  if (/^-?\d+(?:\.\d+)?$/.test(trimmed)) return Number(trimmed)
  if (trimmed.startsWith('"') && trimmed.endsWith('"')) {
    try {
      return JSON.parse(trimmed)
    } catch {
      return trimmed.slice(1, -1)
    }
  }
  return trimmed
}

/** Parses indented key-value YAML generated for `<workspace>/.partom/config.yaml`. */
function parseSimpleYaml(text: string): Record<string, unknown> {
  const root: Record<string, unknown> = {}
  const stack: Array<{ readonly indent: number; readonly obj: Record<string, unknown> }> = [
    { indent: -1, obj: root }
  ]
  for (const rawLine of text.split(/\r?\n/)) {
    if (rawLine.trim() === '' || rawLine.trim().startsWith('#')) continue
    const indent = rawLine.length - rawLine.trimStart().length
    const trimmed = rawLine.trim()
    const colonIdx = trimmed.indexOf(':')
    if (colonIdx <= 0) continue
    const key = trimmed.slice(0, colonIdx).trim()
    const rest = trimmed.slice(colonIdx + 1).trim()
    while (stack.length > 1 && stack[stack.length - 1]!.indent >= indent) {
      stack.pop()
    }
    const parent = stack[stack.length - 1]!.obj
    if (rest === '') {
      const child: Record<string, unknown> = {}
      parent[key] = child
      stack.push({ indent, obj: child })
    } else {
      parent[key] = parseYamlScalar(rest)
    }
  }
  return root
}

/** Writes `<workspace>/.partom/config.{ts,json,yaml}` (defaulting to `.ts`) and returns its path. */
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
  } else if (format === 'json') {
    writeFileSync(targetPath, `${JSON.stringify(config, null, 2)}\n`, 'utf8')
  } else {
    writeFileSync(targetPath, `${serializeYamlValue(config, 0)}\n`, 'utf8')
  }
  return targetPath
}

/** Loads `<workspace>/.partom/config.{ts,json,yaml}`, rejecting ambiguous multiple formats. */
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
      `No workspace config found in ${partomDir} (expected config.ts, config.json, or config.yaml)`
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
  if (found.format === 'yaml') {
    const parsed = parseSimpleYaml(
      readFileSync(found.path, 'utf8')
    ) as unknown as IWorkspacePartomConfig
    return { format: 'yaml', path: found.path, config: parsed }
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
 * Links a project directory into `<workspace>/.partom/config.{ts,json,yaml}`, preserving existing
 * links.
 */
export async function linkWorkspaceProject(
  workspaceRoot: string,
  input: ILinkWorkspaceProjectInput
): Promise<{ readonly configPath: string; readonly config: IWorkspacePartomConfig }> {
  let existingProjects: Readonly<Record<string, ILinkedProjectEntry>> = {}
  let format: WorkspaceConfigFormat = input.format ?? 'ts'
  try {
    const prev = await loadWorkspaceConfig(workspaceRoot)
    existingProjects = prev.config.link?.projects ?? {}
    if (input.format === undefined) format = prev.format
  } catch {
    /* First-time link initializes a fresh workspace config. */
  }
  const nextConfig: IWorkspacePartomConfig = {
    version: 1,
    org: input.org,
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

/** Reads a string flag from parsed CLI args, returning `undefined` when absent or boolean. */
function stringFlag(args: IArgs, flag: string): string | undefined {
  const raw = args.flags.get(flag)
  return typeof raw === 'string' ? raw : undefined
}

/**
 * CLI handler for `partom link --org <id> --workspace <id> --project <id> [--dir .] [--metadata
 * ./metadata] [--format ts|json|yaml]`.
 */
export async function linkCommand(args: IArgs): Promise<number> {
  const workspaceRoot = resolve(stringFlag(args, '--root') ?? process.cwd())
  const orgId = stringFlag(args, '--org') ?? ''
  const wsId = stringFlag(args, '--workspace') ?? ''
  const projectId = stringFlag(args, '--project') ?? ''
  if (orgId === '' || wsId === '' || projectId === '') {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      'Usage: partom link --org <orgId> --workspace <workspaceId> --project <projectId> [--dir <dir>] [--metadata <dir>] [--service <url>] [--format ts|json|yaml]'
    )
  }
  const rawFmt = stringFlag(args, '--format')
  const format: WorkspaceConfigFormat = rawFmt === 'json' || rawFmt === 'yaml' ? rawFmt : 'ts'
  const projectDir = stringFlag(args, '--dir') ?? '.'
  const metadataDir = stringFlag(args, '--metadata') ?? join(projectDir, 'metadata')
  const catalogUrl = stringFlag(args, '--service') ?? 'http://127.0.0.1:5173'
  const userId = stringFlag(args, '--user') ?? 'local'
  const email = stringFlag(args, '--email')

  const linked = await linkWorkspaceProject(workspaceRoot, {
    org: { id: orgId, catalogUrl },
    workspace: { id: wsId },
    user: { id: userId, ...(email !== undefined ? { email } : {}) },
    projectId,
    projectDir,
    metadataDir,
    format
  })
  const bindings = scanLinkedMetadataBindings(workspaceRoot, metadataDir)
  console.log(
    JSON.stringify({
      ok: true,
      configPath: linked.configPath,
      projectId,
      bindingsCount: bindings.length,
      bindings
    })
  )
  return ExitCode.ok
}
