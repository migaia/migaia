/**
 * Self-hosted Studio codegen driver for `apps/part-editor`: scans, graphs, checks, and emits the
 * Tianshu Studio application from `apps/part-editor/metadata/` via `@migaia/part-host` and
 * `reactTarget` from `@migaia/part-plugin-react`.
 */
import { rmSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  buildGraph,
  checkProject,
  createHostError,
  generate,
  HostErrorCode,
  scanProject,
  type IFinding,
  type IGraph,
  type IProject,
  type IProjectConfig
} from '@migaia/part-host'
import { reactTarget } from '@migaia/part-plugin-react'

/**
 * Canonical root directory of the self-hosted Studio metadata project
 * (`apps/part-editor/metadata`).
 */
export const STUDIO_METADATA_ROOT = resolve(fileURLToPath(new URL('../metadata', import.meta.url)))

/** Canonical output directory for the generated Studio React app (`apps/part-editor/src/generated`). */
export const STUDIO_GENERATED_DIR = resolve(fileURLToPath(new URL('./generated', import.meta.url)))

/** Options accepted by `emitStudioMetadata` and `generateStudioMetadata`. */
export type IStudioEmitOptions = {
  /** Override metadata project directory (defaults to `STUDIO_METADATA_ROOT`). */
  readonly metadataRoot?: string
  /** Target output directory (defaults to `STUDIO_GENERATED_DIR`). */
  readonly outDir?: string
  /** Emit development instrumentation and devmap (`default: false`). */
  readonly dev?: boolean
  /** Optional router engine override applied without mutating page JSONs. */
  readonly router?: IProjectConfig['router']
}

/** Result of emitting the self-hosted Studio metadata project through `@migaia/part-host`. */
export type IStudioMetadataEmitResult = {
  readonly project: IProject
  readonly graph: IGraph
  readonly findings: readonly IFinding[]
  readonly files: ReadonlyMap<string, string>
}

/** Applies optional non-destructive config overrides (such as router engine switching). */
function applyStudioOverrides(project: IProject, options?: IStudioEmitOptions): IProject {
  if (options?.router === undefined) return project
  return {
    ...project,
    config: {
      ...project.config,
      router: options.router
    }
  }
}

/**
 * Scans, graphs, checks, and emits React TSX for `apps/part-editor/metadata/` via
 * `@migaia/part-host` and `reactTarget`.
 */
export async function emitStudioMetadata(
  options?: IStudioEmitOptions
): Promise<IStudioMetadataEmitResult> {
  /** Metadata root directory to scan. */
  const metadataRoot = options?.metadataRoot ?? STUDIO_METADATA_ROOT
  /** Target output directory used for relative module specifiers. */
  const outDir = resolve(options?.outDir ?? STUDIO_GENERATED_DIR)
  /** Scanned project metadata and resolved plugins. */
  const scanned = await scanProject(metadataRoot)
  /** Project with optional in-memory router override applied. */
  const project = applyStudioOverrides(scanned, options)
  /** Point-line-surface capability graph. */
  const graph = buildGraph(project)
  /** Static AST and contract findings. */
  const findings = checkProject(project)
  /** Emitted virtual Studio source files. */
  const files = reactTarget.emit(project, graph, {
    outDir,
    dev: options?.dev ?? false
  })
  return { project, graph, findings, files }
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
    throw createHostError(HostErrorCode.METADATA_PROBLEMS, errors.join('\n'))
  }
  rmSync(outDir, { recursive: true, force: true })
  /** Written absolute file paths. */
  const written = generate(
    result.project,
    result.graph,
    { outDir, dev: options?.dev ?? false },
    reactTarget
  )
  return { ...result, written }
}
