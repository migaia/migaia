/**
 * Material management console codegen & inspector for `apps/part-console`: scans, graphs, checks,
 * and emits the console metadata project via `@migaia/part-host` and `reactTarget` from
 * `@migaia/part-plugin-react`, supporting interchangeable router, store, and resource engines with
 * zero page JSON edits while keeping Studio-only units isolated from the console.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildGraph,
  checkProject,
  createHostError,
  generate,
  generateProjectTypes,
  HostErrorCode,
  queryOverview,
  scanProject,
  type IFinding,
  type IGraph,
  type IProject,
  type IProjectConfig,
  type IUnit
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'

/** Canonical root directory of the console's own metadata project (`apps/part-console/metadata`). */
export const CONSOLE_METADATA_ROOT = resolve(fileURLToPath(new URL('../metadata', import.meta.url)))

/**
 * Canonical output directory for the console's generated React application
 * (`apps/part-console/src/generated`).
 */
export const CONSOLE_GENERATED_DIR = resolve(fileURLToPath(new URL('./generated', import.meta.url)))

/** Interchangeable engine selection applied in-memory without editing page metadata JSON. */
export type IConsoleEngineOverride = {
  readonly router?: IProjectConfig['router']
  readonly store?: 'builtin' | 'zustand'
  readonly resource?: 'builtin' | 'tanstack' | 'ahooks'
}

/** Options accepted by `emitConsoleMetadata` and `generateConsoleMetadata`. */
export type IConsoleEmitOptions = {
  readonly metadataRoot?: string
  readonly outDir?: string
  readonly dev?: boolean
  readonly engines?: IConsoleEngineOverride
}

/** Result of emitting the console's own metadata project through `@migaia/part-host`. */
export type IConsoleMetadataEmitResult = {
  readonly project: IProject
  readonly graph: IGraph
  readonly findings: readonly IFinding[]
  readonly files: ReadonlyMap<string, string>
}

/** Registered material definitions grouped by library namespace (`shadcn`, `layout`, `workbench`). */
export type ILibraryMaterialGroup = {
  readonly library: string
  readonly units: readonly IUnit[]
}

/** Material audit report produced for a project in the management console. */
export type IConsoleProjectReport = {
  readonly root: string
  readonly org: string
  readonly project: string
  readonly libraryUsage: Readonly<Record<string, number>>
  readonly findings: readonly IFinding[]
  readonly problems: readonly string[]
  readonly overview: ReturnType<typeof queryOverview>
}

/** Extracts the `<library>` namespace prefix from a namespaced unit id (or `'local'`). */
function libraryNamespaceOf(id: string): string {
  /** Position of the namespace separator. */
  const colon = id.indexOf(':')
  return colon > 0 ? id.slice(0, colon) : 'local'
}

/** Applies optional router/store/resource engine overrides in memory without mutating page JSONs. */
function applyEngineOverrides(project: IProject, engines?: IConsoleEngineOverride): IProject {
  if (engines === undefined) return project
  /** Updated unit map with requested store/resource emitter tags. */
  const units = new Map(project.units)
  if (engines.store !== undefined) {
    /** Store emit plugin id (`'zustand'` or omitted for built-in). */
    const storeEmit = engines.store === 'builtin' ? undefined : engines.store
    for (const [key, unit] of units) {
      if (unit.config.kind !== 'store') continue
      units.set(key, {
        ...unit,
        config: { ...unit.config, emit: storeEmit }
      })
    }
  }
  if (engines.resource !== undefined) {
    /** Resource emit plugin id (`'tanstack'`, `'ahooks'`, or omitted for built-in). */
    const resEmit = engines.resource === 'builtin' ? undefined : engines.resource
    for (const [key, unit] of units) {
      if (unit.config.kind !== 'resource') continue
      units.set(key, {
        ...unit,
        config: { ...unit.config, emit: resEmit }
      })
    }
  }
  return {
    ...project,
    config: {
      ...project.config,
      ...(engines.router !== undefined ? { router: engines.router } : {})
    },
    units
  }
}

/**
 * Scans, graphs, checks, and emits React TSX for `apps/part-console/metadata/` via
 * `@migaia/part-host` and `reactTarget`.
 */
export async function emitConsoleMetadata(
  options?: IConsoleEmitOptions
): Promise<IConsoleMetadataEmitResult> {
  /** Metadata root directory to scan. */
  const metadataRoot = options?.metadataRoot ?? CONSOLE_METADATA_ROOT
  /** Resolved output directory used for relative module specifiers. */
  const outDir = resolve(options?.outDir ?? CONSOLE_GENERATED_DIR)
  /** Raw scanned console metadata project. */
  const scanned = await scanProject(metadataRoot)
  /** Project with optional in-memory engine overrides applied. */
  const project = applyEngineOverrides(scanned, options?.engines)
  /** Point-line-surface capability graph for all console pages and actions. */
  const graph = buildGraph(project)
  /** Static AST & contract check findings. */
  const findings = checkProject(project)
  /** Emitted virtual source files (pages, wiring, app, devmap). */
  const files = reactTarget.emit(project, graph, {
    outDir,
    dev: options?.dev ?? false
  })
  return { project, graph, findings, files }
}

/**
 * Synthesizes `generated/boot.ts` strictly from the scanned metadata project (`resource:catalog`
 * declared read ops and app-scoped stores) with zero hardcoded reader lists.
 */
function emitMetadataBootModule(project: IProject): string {
  /** Catalog resource unit declaring all read operations mirrored into the catalog store. */
  const catalogUnit = project.units.get('resource:catalog')
  /** Declared read op keys on `resource:catalog`. */
  const readOps =
    catalogUnit !== undefined &&
    catalogUnit.config.kind === 'resource' &&
    Array.isArray(catalogUnit.config.reads)
      ? [...catalogUnit.config.reads]
      : []
  /** App-scoped store ids required by `startConsoleClientSync`. */
  const storeIds = ['catalog', 'session', 'ui'].filter((id) => project.units.has(`store:${id}`))
  /** Wiring imports derived directly from metadata declarations. */
  const wiringImports = [
    'i18n',
    ...readOps.map((op) => `read_catalog_${op}`),
    ...storeIds.map((id) => `store_${id}`)
  ]
  /** Reader map entries derived directly from `resource:catalog` read ops. */
  const readerEntries = readOps.map((op) => `      ${op}: read_catalog_${op}`).join(',\n')
  /** Resource fetcher helper bindings exported by `metadata/resources/catalog.ts`. */
  const fetcherPairs: readonly (readonly [string, string])[] = [
    ['orgSummary', 'fetchOrgSummary'],
    ['materialCenter', 'fetchMaterialCenter'],
    ['projectIntegrations', 'fetchProjectIntegrations'],
    ['platformIntegrations', 'fetchPlatformIntegrations'],
    ['devSessions', 'fetchDevSessions'],
    ['mapNode', 'fetchMapNode']
  ]
  const lines = [
    '// GENERATED from scanned project metadata by codegen-console.ts. Do not edit.',
    "import { startConsoleClientSync } from '../../metadata/helpers/client-sync-boot.ts'",
    "import { startDevAutoReload } from '../../metadata/helpers/dev-reload.ts'",
    `import { ${fetcherPairs.map(([, fn]) => fn).join(', ')} } from '../../metadata/resources/catalog.ts'`,
    `import { ${wiringImports.join(', ')} } from './wiring.ts'`,
    "import { CONSOLE_CONFIG_ID, DEV_VERSION_PATH } from '../text.ts'",
    '',
    '/** Boots metadata-owned Console client sync and dev auto-reload from generated wiring. */',
    'export function bootConsole(): void {',
    '  startConsoleClientSync({',
    '    i18n,',
    '    session: store_session as never,',
    '    ui: store_ui as never,',
    '    catalog: store_catalog as never,',
    '    readers: {',
    readerEntries,
    '    },',
    '    fetchers: {',
    fetcherPairs.map(([key, fn]) => `      ${key}: ${fn}`).join(',\n'),
    '    }',
    '  })',
    '  startDevAutoReload(CONSOLE_CONFIG_ID, DEV_VERSION_PATH)',
    '}',
    ''
  ]
  return lines.join('\n')
}

/**
 * Emits and writes the generated console application into `outDir` (default
 * `apps/part-console/src/generated`), returning the full emit result and written file paths.
 */
export async function generateConsoleMetadata(
  options?: IConsoleEmitOptions
): Promise<IConsoleMetadataEmitResult & { readonly written: readonly string[] }> {
  /** Resolved target directory on disk. */
  const outDir = resolve(options?.outDir ?? CONSOLE_GENERATED_DIR)
  /** Emission result computed in memory. */
  const result = await emitConsoleMetadata({ ...options, outDir })
  /** Blocking errors across graph consistency and static checks. */
  const errors = [
    ...result.graph.problems,
    ...result.findings.filter((f) => f.level === 'error').map((f) => f.message)
  ]
  if (errors.length > 0) {
    throw createHostError(HostErrorCode.METADATA_PROBLEMS, errors.join('\n'))
  }
  rmSync(outDir, { recursive: true, force: true })
  /** Written absolute paths. */
  const written = generate(
    result.project,
    result.graph,
    { outDir, dev: options?.dev ?? false },
    reactTarget
  )
  /** Emitted client bootstrap wiring derived from scanned metadata units. */
  const bootPath = join(outDir, 'boot.ts')
  writeFileSync(bootPath, emitMetadataBootModule(result.project))
  /** Metadata root where `.generated/project-types.d.ts` lives. */
  const metadataRoot = resolve(options?.metadataRoot ?? CONSOLE_METADATA_ROOT)
  /** Emitted project-scoped TypeScript declarations for typed effect/derive materials. */
  const typesPath = join(metadataRoot, '.generated', 'project-types.d.ts')
  mkdirSync(join(metadataRoot, '.generated'), { recursive: true })
  writeFileSync(typesPath, generateProjectTypes(result.project))
  return { ...result, written: [...written, bootPath] }
}

/**
 * Material management console inspector backed by `@migaia/part-host`. Lists registered
 * multi-library materials and audits project-level material usage in O(V+E).
 */
export class ConsoleMaterialInspector {
  /** Scanned baseline project holding the console's registered library plugins. */
  readonly #baseline: IProject

  /** Creates an inspector over a scanned baseline project. */
  constructor(baseline: IProject) {
    this.#baseline = baseline
  }

  /** Opens a new console inspector over `metadataRoot` (defaults to `CONSOLE_METADATA_ROOT`). */
  static async open(metadataRoot = CONSOLE_METADATA_ROOT): Promise<ConsoleMaterialInspector> {
    /** Scanned baseline project with registered console plugins. */
    const baseline = await scanProject(metadataRoot)
    return new ConsoleMaterialInspector(baseline)
  }

  /** Groups all registered library part definitions by namespace in a single linear pass. */
  listByLibrary(): readonly ILibraryMaterialGroup[] {
    /** Grouped buckets preserving first-seen library order. */
    const buckets = new Map<string, IUnit[]>()
    for (const unit of this.#baseline.units.values()) {
      if (unit.kind !== 'part') continue
      /** Library namespace prefix (e.g. `shadcn`, `layout`, `workbench`, `router`). */
      const library = unit.source ?? libraryNamespaceOf(unit.id)
      /** Mutable list for this library bucket. */
      let list = buckets.get(library)
      if (list === undefined) {
        list = []
        buckets.set(library, list)
      }
      list.push(unit)
    }
    return [...buckets.entries()].map(([library, units]) => ({ library, units }))
  }

  /** Audits a target project directory for library usage counts, graph problems, and check findings. */
  async inspectProject(projectRoot: string): Promise<IConsoleProjectReport> {
    /** Scanned project metadata. */
    const project = await scanProject(projectRoot)
    /** Capability graph for the project. */
    const graph = buildGraph(project)
    /** Contract check findings. */
    const findings = checkProject(project)
    /** Count of page-node instances grouped by `<library>` namespace. */
    const usage: Record<string, number> = {}
    for (const edge of graph.edges) {
      if (edge.type !== 'instance-of' || edge.from.startsWith('node:fragment:')) continue
      /** Part id after `part:` prefix. */
      const partId = edge.to.startsWith('part:') ? edge.to.slice('part:'.length) : edge.to
      /** Namespace of the instantiated part. */
      const lib = libraryNamespaceOf(partId)
      usage[lib] = (usage[lib] ?? 0) + 1
    }
    return {
      root: project.root,
      org: project.info.org,
      project: project.info.project,
      libraryUsage: usage,
      findings,
      problems: graph.problems,
      overview: queryOverview(graph)
    }
  }
}
