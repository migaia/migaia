/**
 * Material management console codegen & inspector for `apps/part-console`: uses the unified
 * `@migaia/part-host` `PartHost` with configurable library and interchangeable engine plugins
 * (`tanstackRouterPlugin` / `reactRouterPlugin`, `tanstackQueryPlugin` / `ahooksQueryPlugin`,
 * `domPlugin`, `layoutsPlugin`, `shadcnPlugin`, `routerPlugin`, `workbenchPlugin`) — strictly
 * separated from page-authoring `studioPlugin` (`apps/part-editor`).
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createPartHost,
  queryOverview,
  type ICodegenFinding,
  type ICodegenGraph,
  type ICodegenProject,
  type IPartHost,
  type IPartHostPlugin,
  type IPluginUnitDefinition,
  type IProjectEngines
} from '@migaia/part-host'
import { layoutsPlugin } from '@migaia/part-layouts'
import { devtoolsCodegenPlugin as devtoolsPlugin } from '@migaia/part-plugin-devtools/codegen'
import { domPlugin } from '@migaia/part-plugin-dom'
import { ahooksQueryPlugin } from '@migaia/part-plugin-query-ahooks'
import { tanstackQueryPlugin } from '@migaia/part-plugin-query-tanstack'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { reactRouterPlugin } from '@migaia/part-plugin-router-react-router'
import { tanstackRouterPlugin } from '@migaia/part-plugin-router-tanstack'
import { shadcnPlugin } from '@migaia/part-plugin-shadcn'
import { workbenchPlugin } from '@migaia/part-plugin-workbench'

/** Canonical root directory of the console's own metadata project (`apps/part-console/metadata`). */
export const CONSOLE_METADATA_ROOT = resolve(fileURLToPath(new URL('../metadata', import.meta.url)))

/**
 * Canonical output directory for the console's generated React application
 * (`apps/part-console/src/generated`).
 */
export const CONSOLE_GENERATED_DIR = resolve(fileURLToPath(new URL('./generated', import.meta.url)))

/** Options accepted by `emitConsoleMetadata` and `generateConsoleMetadata`. */
export type IConsoleEmitOptions = {
  readonly metadataRoot?: string
  readonly outDir?: string
  readonly dev?: boolean
  readonly engines?: IProjectEngines
  readonly extraPlugins?: readonly IPartHostPlugin[]
}

/** Result of emitting the console's own metadata project through `PartHost`. */
export type IConsoleMetadataEmitResult = {
  readonly project: ICodegenProject
  readonly graph: ICodegenGraph
  readonly findings: readonly ICodegenFinding[]
  readonly files: ReadonlyMap<string, string>
}

/** Registered material definitions grouped by library namespace (`shadcn`, `chart`, `antd`, etc.). */
export type ILibraryMaterialGroup = {
  readonly library: string
  readonly definitions: readonly IPluginUnitDefinition[]
}

/** Material audit report produced for a project in the management console. */
export type IConsoleProjectReport = {
  readonly root: string
  readonly org: string
  readonly project: string
  readonly libraryUsage: Readonly<Record<string, number>>
  readonly findings: readonly ICodegenFinding[]
  readonly problems: readonly string[]
  readonly overview: ReturnType<typeof queryOverview>
}

/** Extracts the `<library>` namespace prefix from a namespaced unit id (or `'local'`). */
function libraryNamespaceOf(id: string): string {
  /** Position of the namespace separator. */
  const colon = id.indexOf(':')
  return colon > 0 ? id.slice(0, colon) : 'local'
}

/** Selects the interchangeable router & query engine plugins matching `engines`. */
function enginePluginsFor(engines: IProjectEngines | undefined): readonly IPartHostPlugin[] {
  /** Selected engine plugin list. */
  const list: IPartHostPlugin[] = []
  if (engines?.router === 'react-router') {
    list.push(reactRouterPlugin())
  } else if (engines?.router === 'tanstack' || engines?.router === undefined) {
    list.push(tanstackRouterPlugin())
  }
  if (engines?.resource === 'ahooks') {
    list.push(ahooksQueryPlugin())
  } else if (engines?.resource === 'tanstack' || engines?.resource === undefined) {
    list.push(tanstackQueryPlugin())
  }
  return list
}

/**
 * Creates a unified `PartHost` for `apps/part-console` (material catalog & governance). Notice it
 * intentionally excludes `studioPlugin` so editor-only primitives never leak into the console.
 */
export function createConsolePartHost(
  extraPlugins: readonly IPartHostPlugin[] = []
): Promise<IPartHost> {
  return createPartHost({
    plugins: [
      domPlugin({ strictObserverThreshold: true }),
      layoutsPlugin(),
      shadcnPlugin({ heavySubpaths: true }),
      routerPlugin(),
      workbenchPlugin(),
      ...extraPlugins
    ]
  })
}

/**
 * Scans, graphs, checks, and emits React TSX for `apps/part-console/metadata/` via `PartHost` +
 * `reactPlugin` and the requested interchangeable engine matrix. Never registers `studioPlugin`,
 * preserving the Console vs Studio boundary.
 */
export async function emitConsoleMetadata(
  options?: IConsoleEmitOptions
): Promise<IConsoleMetadataEmitResult> {
  /** Target output directory for emitted files. */
  const outDir = options?.outDir ?? 'src/generated'
  /** Active router & query engine plugins matching the requested engine override. */
  const activeEnginePlugins = enginePluginsFor(options?.engines)
  /** Console `PartHost` equipped with React TSX codegen target, active engine plugins, & devtools. */
  const host = await createConsolePartHost([
    reactPlugin(),
    ...activeEnginePlugins,
    devtoolsPlugin({ enabled: options?.dev === true }),
    ...(options?.extraPlugins ?? [])
  ])
  try {
    /** Raw scanned console metadata project. */
    const scanned = host.scan(options?.metadataRoot ?? CONSOLE_METADATA_ROOT)
    /** Project with optional in-place `engines` override applied without mutating page JSONs. */
    const project: ICodegenProject = options?.engines
      ? {
          ...scanned,
          info: {
            ...scanned.info,
            engines: {
              ...scanned.info.engines,
              ...options.engines
            }
          }
        }
      : scanned
    /** Point-line-surface capability graph for all console pages and actions. */
    const graph = host.graph(project)
    /** Static AST & contract check findings. */
    const findings = host.check(project, graph)
    /** Emitted virtual source files (pages, wiring, router, query-client, app, manifests). */
    const files = host.codegen.emit(project, graph, {
      outDir,
      dev: options?.dev ?? false
    })
    return { project, graph, findings, files }
  } finally {
    await host.dispose()
  }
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
    throw new Error(`Console metadata generation failed:\n${errors.join('\n')}`)
  }
  rmSync(outDir, { recursive: true, force: true })
  /** Written absolute paths. */
  const written: string[] = []
  for (const [filePath, content] of result.files) {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, content, 'utf8')
    written.push(filePath)
  }
  return { ...result, written }
}

/**
 * Material management console inspector backed by the unified `PartHost`. Lists registered
 * multi-library materials and audits project-level material usage in O(V+E).
 */
export class ConsoleMaterialInspector {
  /** Underlying unified `PartHost`. */
  readonly #host: IPartHost

  /** Creates an inspector over an initialized console `PartHost`. */
  constructor(host: IPartHost) {
    this.#host = host
  }

  /** Opens a new console inspector with optional additional library plugins (charts, antd, etc.). */
  static async open(
    extraPlugins: readonly IPartHostPlugin[] = []
  ): Promise<ConsoleMaterialInspector> {
    /** Assembled console PartHost. */
    const host = await createConsolePartHost(extraPlugins)
    return new ConsoleMaterialInspector(host)
  }

  /** Groups all registered library definitions by namespace in a single linear pass. */
  listByLibrary(): readonly ILibraryMaterialGroup[] {
    /** Grouped buckets preserving first-seen library order. */
    const buckets = new Map<string, IPluginUnitDefinition[]>()
    for (const def of this.#host.definitions()) {
      /** Library namespace prefix (e.g. `shadcn`, `layout`, `dom`, `workbench`). */
      const library =
        def.config.kind === 'part' && def.config.library
          ? def.config.library
          : libraryNamespaceOf(def.id)
      /** Mutable list for this library bucket. */
      let list = buckets.get(library)
      if (list === undefined) {
        list = []
        buckets.set(library, list)
      }
      list.push(def)
    }
    return [...buckets.entries()].map(([library, definitions]) => ({ library, definitions }))
  }

  /** Audits a target project directory for library usage counts, graph problems, and check findings. */
  inspectProject(projectRoot: string): IConsoleProjectReport {
    /** Scanned project metadata. */
    const project = this.#host.scan(projectRoot)
    /** Capability graph for the project. */
    const graph = this.#host.graph(project)
    /** Contract check findings. */
    const findings = this.#host.check(project, graph)
    /** Count of page-node instances grouped by `<library>` namespace. */
    const usage: Record<string, number> = {}
    for (const edge of graph.edges) {
      if (edge.type !== 'instance-of') continue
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

  /** Disposes the underlying unified `PartHost`. */
  async dispose(): Promise<void> {
    await this.#host.dispose()
  }
}
