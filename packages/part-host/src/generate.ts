/**
 * Generator orchestrator (`@migaia/part-host`): Delegates code emission to an injected
 * `IGenerateTarget` (e.g. `reactTarget` from `@migaia/part-plugin-react`) and incrementally writes
 * only files whose contents changed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { checkProject, type IFinding } from './check.ts'
import type { IGenerateOptions, IGenerateTarget } from './emit/kit.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { buildGraph, type IGraph } from './graph.ts'
import { emitProjectNodeStylesCss } from './node-styles.ts'
import { scanProject, type IProject } from './scan.ts'
import { hostErrorText } from './text.ts'

export type { IGenerateOptions, IGenerateTarget }

/** Options for the shared `scan -> graph -> check -> generate` pipeline (`generateProject`). */
export type IGenerateProjectOptions = {
  /** Target project root directory containing `part.config.ts`, `pages/`, and unit folders. */
  readonly projectDir: string
  /** Destination directory for emitted code (defaults to `<projectDir>/.generated`). */
  readonly outDir?: string
  /** Codegen target (e.g. `reactTarget` from `@migaia/part-plugin-react`). */
  readonly target?: IGenerateTarget
  /** When true (default), emits dev markers and HMR hooks; set `false` for production codegen. */
  readonly dev?: boolean
  /** Optional strict metadata-discipline flag forwarded to `checkProject`. */
  readonly strict?: boolean
  /** Optional app root directory forwarded to `checkProject` for `APP_HANDWRITTEN_UI` checks. */
  readonly appRoot?: string
  /** When true, runs `scan -> graph -> check` only and skips emitting files. */
  readonly checkOnly?: boolean
  /**
   * When true (default), throws a coded `METADATA_PROBLEMS` error when graph or contract errors
   * occur. Set `false` to inspect `{ ok: false, findings, errors }` without throwing.
   */
  readonly throwOnError?: boolean
}

/** Result returned by `generateProject`. */
export type IGenerateProjectResult = {
  /** True when the pipeline completed with zero graph problems and zero error findings. */
  readonly ok: boolean
  /** Scanned project metadata and units. */
  readonly project: IProject
  /** Built relationship graph. */
  readonly graph: IGraph
  /** Combined findings across graph problems and `checkProject` diagnostics. */
  readonly findings: readonly IFinding[]
  /** Subset of `findings` with `level === 'error'`. */
  readonly errors: readonly IFinding[]
  /** Resolved generated output directory, when applicable. */
  readonly outDir?: string
  /** Emitted file paths actually written to disk (empty when `checkOnly` or `!ok`). */
  readonly written: readonly string[]
}

/**
 * Executes the canonical `scanProject -> buildGraph -> checkProject -> generate` pipeline once.
 * Shared by `partom generate`, platform app servers, and `buildProdStaticApp`.
 */
export async function generateProject(
  options: IGenerateProjectOptions
): Promise<IGenerateProjectResult> {
  /** Resolved absolute project directory. */
  const projectDir = resolve(options.projectDir)
  /** Scanned project units, pages, and fragments. */
  const project = await scanProject(projectDir)
  /** Relationship graph built from scanned metadata. */
  const graph = buildGraph(project)
  /** Contract and metadata-discipline findings. */
  const checkFindings = checkProject(project, {
    ...(options.strict === undefined ? {} : { strict: options.strict }),
    ...(options.appRoot === undefined ? {} : { appRoot: options.appRoot })
  })
  /** Graph consistency problems normalized into error findings. */
  const graphFindings: IFinding[] = graph.problems.map((message) => ({
    level: 'error',
    path: projectDir,
    message
  }))
  /** All findings across graph and contract check stages. */
  const findings: readonly IFinding[] = [...graphFindings, ...checkFindings]
  /** Blocking error findings across graph and contract check stages. */
  const errors: readonly IFinding[] = findings.filter((f) => f.level === 'error')
  /** Resolved output directory when emitting generated files. */
  const outDir =
    options.outDir !== undefined
      ? resolve(options.outDir)
      : options.checkOnly === true
        ? undefined
        : join(projectDir, '.generated')

  if (errors.length > 0) {
    if (options.throwOnError !== false) {
      throw createHostError(
        HostErrorCode.METADATA_PROBLEMS,
        hostErrorText.metadataProblems(errors.map((e) => e.message))
      )
    }
    return {
      ok: false,
      project,
      graph,
      findings,
      errors,
      ...(outDir === undefined ? {} : { outDir }),
      written: []
    }
  }
  if (options.checkOnly === true) {
    return {
      ok: true,
      project,
      graph,
      findings,
      errors: [],
      ...(outDir === undefined ? {} : { outDir }),
      written: []
    }
  }
  if (options.target === undefined) {
    throw createHostError(
      HostErrorCode.PLUGIN_NOT_FOUND,
      hostErrorText.pluginNotFound('generate target', projectDir)
    )
  }
  /** Emitted files written to `outDir`. */
  const written = generate(
    project,
    graph,
    { outDir: outDir ?? join(projectDir, '.generated'), dev: options.dev ?? true },
    options.target
  )
  return {
    ok: true,
    project,
    graph,
    findings,
    errors: [],
    outDir: outDir ?? join(projectDir, '.generated'),
    written
  }
}

/** Generates every file using `target`; returns paths written (unchanged files skipped). */
export function generate(
  project: IProject,
  graph: IGraph,
  options: IGenerateOptions,
  target: IGenerateTarget
): string[] {
  if (graph.problems.length > 0) {
    throw createHostError(
      HostErrorCode.METADATA_PROBLEMS,
      hostErrorText.metadataProblems(graph.problems)
    )
  }
  /** Emitted virtual file map from the selected target. */
  const files = target.emit(project, graph, options)
  /** Deterministic responsive & state CSS emitted only when at least one node uses those layers. */
  const nodeStylesCss = emitProjectNodeStylesCss(project, options.dev !== false)
  /** Path to the generated responsive/state stylesheet; always present beside a dev app module. */
  const nodeStylesFile = join(options.outDir, 'node-styles.css')
  /** Generated app module that imports the stylesheet. */
  const appFile = join(options.outDir, 'app.tsx')
  /** Emitted source of the app module, when the target emits one. */
  const appSource = files.get(appFile)
  // A dev app module always imports the stylesheet, empty or not: the app module exports the route
  // table and cannot hot-update, so adding the import with the first style would reload the preview.
  if (nodeStylesCss.length > 0 || (options.dev !== false && appSource !== undefined)) {
    files.set(nodeStylesFile, nodeStylesCss)
    if (appSource !== undefined && !appSource.includes('./node-styles.css')) {
      files.set(appFile, `import './node-styles.css'\n${appSource}`)
    }
  } else if (existsSync(nodeStylesFile)) {
    files.set(nodeStylesFile, '')
  }
  /** File paths actually written to disk (unchanged files are skipped). */
  const written: string[] = []
  for (const [file, text] of files) {
    if (existsSync(file) && readFileSync(file, 'utf8') === text) continue
    mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, text)
    written.push(file)
  }
  return written
}
