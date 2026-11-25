/**
 * Self-hosted Studio codegen driver for `apps/part-editor`: scans, graphs, checks, and emits the
 * Studio application from `apps/part-editor/metadata/` via the unified `@migaia/part-host`
 * `PartHost` with `studio:*`, `layout:*`, `shadcn:*`, `chart:*`, `graphics:*`, `router:*`, and
 * interchangeable router/store/resource engine plugins.
 */
import { mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  createPartHost,
  type ICodegenFinding,
  type ICodegenGraph,
  type ICodegenProject,
  type IPartHost,
  type IPartHostPlugin,
  type IProjectEngines
} from '@migaia/part-host'
import { layoutsPlugin } from '@migaia/part-layouts'
import { chartPlugins } from '@migaia/part-plugin-chart'
import { devtoolsCodegenPlugin as devtoolsPlugin } from '@migaia/part-plugin-devtools/codegen'
import { domPlugin } from '@migaia/part-plugin-dom'
import { graphicsPlugin } from '@migaia/part-plugin-graphics'
import { ahooksQueryPlugin } from '@migaia/part-plugin-query-ahooks'
import { tanstackQueryPlugin } from '@migaia/part-plugin-query-tanstack'
import { reactPlugin } from '@migaia/part-plugin-react'
import { routerPlugin } from '@migaia/part-plugin-router'
import { reactRouterPlugin } from '@migaia/part-plugin-router-react-router'
import { tanstackRouterPlugin } from '@migaia/part-plugin-router-tanstack'
import { shadcnPlugin } from '@migaia/part-plugin-shadcn'
import { studioPlugin } from '@migaia/part-plugin-studio'

/**
 * Canonical root directory of the self-hosted Studio metadata project
 * (`apps/part-editor/metadata`).
 */
export const STUDIO_METADATA_ROOT = resolve(fileURLToPath(new URL('../metadata', import.meta.url)))

/** Canonical output directory for the generated Studio React app (`apps/part-editor/src/generated`). */
export const STUDIO_GENERATED_DIR = resolve(fileURLToPath(new URL('./generated', import.meta.url)))

/** Options accepted by `emitStudioMetadata` and `generateStudioMetadata`. */
export type IStudioEmitOptions = {
  readonly metadataRoot?: string
  readonly outDir?: string
  readonly dev?: boolean
  readonly engines?: IProjectEngines
  readonly extraPlugins?: readonly IPartHostPlugin[]
}

/** Result of emitting the self-hosted Studio metadata project through `PartHost`. */
export type IStudioMetadataEmitResult = {
  readonly project: ICodegenProject
  readonly graph: ICodegenGraph
  readonly findings: readonly ICodegenFinding[]
  readonly files: ReadonlyMap<string, string>
}

/** Selects the interchangeable router & query engine plugins matching `engines`. */
function studioEnginePluginsFor(engines: IProjectEngines | undefined): readonly IPartHostPlugin[] {
  /** Active engine plugins for this emit run. */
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
 * Creates a unified `PartHost` preloaded with all Studio plugins (`dom`, `layouts`, `shadcn`,
 * `router`, `studio`, all 4 `chart:*` plugins, and `graphics:*`).
 */
export function createStudioPartHost(
  extraPlugins: readonly IPartHostPlugin[] = []
): Promise<IPartHost> {
  return createPartHost({
    plugins: [
      domPlugin({ strictObserverThreshold: true }),
      layoutsPlugin(),
      shadcnPlugin({ heavySubpaths: true }),
      routerPlugin(),
      studioPlugin({ enforceNamespace: true }),
      ...chartPlugins({ echarts: true, lightweight: true, vega: true, recharts: true }),
      graphicsPlugin({ shader: true, scene: true, useCanvas: true }),
      ...extraPlugins
    ]
  })
}

/**
 * Scans, graphs, checks, and emits React TSX for `apps/part-editor/metadata/` via `PartHost` +
 * `reactPlugin` and the requested interchangeable engine matrix.
 */
export async function emitStudioMetadata(
  options?: IStudioEmitOptions
): Promise<IStudioMetadataEmitResult> {
  /** Target output directory for emitted Studio files. */
  const outDir = options?.outDir ?? 'src/generated'
  /** Active interchangeable router/query engine plugins. */
  const activeEnginePlugins = studioEnginePluginsFor(options?.engines)
  /** Studio `PartHost` with React target, engine plugins, and optional devtools. */
  const host = await createStudioPartHost([
    reactPlugin({ devMarkers: options?.dev ?? false }),
    ...activeEnginePlugins,
    devtoolsPlugin({ enabled: options?.dev === true }),
    ...(options?.extraPlugins ?? [])
  ])
  try {
    /** Raw scanned Studio metadata project. */
    const scanned = host.scan(options?.metadataRoot ?? STUDIO_METADATA_ROOT)
    /** Project with optional in-place `engines` override applied without changing page JSONs. */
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
    /** Capability graph covering studio primitives, dynamic layouts, and chart switchers. */
    const graph = host.graph(project)
    /** Static AST & plugin contract findings. */
    const findings = host.check(project, graph)
    /** Emitted virtual Studio source files. */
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
 * Emits and writes the self-hosted Studio React application to `outDir` (default
 * `apps/part-editor/src/generated`), returning the full emit result and written paths.
 */
export async function generateStudioMetadata(
  options?: IStudioEmitOptions
): Promise<IStudioMetadataEmitResult & { readonly written: readonly string[] }> {
  /** Resolved disk output directory. */
  const outDir = resolve(options?.outDir ?? STUDIO_GENERATED_DIR)
  /** Emission result computed in memory. */
  const result = await emitStudioMetadata({ ...options, outDir })
  /** Blocking errors across graph consistency and static checks. */
  const errors = [
    ...result.graph.problems,
    ...result.findings.filter((f) => f.level === 'error').map((f) => f.message)
  ]
  if (errors.length > 0) {
    throw new Error(`Studio metadata generation failed:\n${errors.join('\n')}`)
  }
  rmSync(outDir, { recursive: true, force: true })
  /** Written absolute file paths. */
  const written: string[] = []
  for (const [filePath, content] of result.files) {
    mkdirSync(dirname(filePath), { recursive: true })
    writeFileSync(filePath, content, 'utf8')
    written.push(filePath)
  }
  return { ...result, written }
}
