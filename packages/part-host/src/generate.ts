/**
 * Generator orchestrator (`@migaia/part-host`): Delegates code emission to an injected
 * `IGenerateTarget` (e.g. `reactTarget` from `@migaia/part-plugin-react`) and incrementally writes
 * only files whose contents changed.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import type { IGenerateOptions, IGenerateTarget } from './emit/kit.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import type { IGraph } from './graph.ts'
import { emitProjectNodeStylesCss } from './node-styles.ts'
import type { IProject } from './scan.ts'
import { hostErrorText } from './text.ts'

export type { IGenerateOptions, IGenerateTarget }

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
  const nodeStylesCss = emitProjectNodeStylesCss(project)
  if (nodeStylesCss.length > 0) {
    const cssFile = join(options.outDir, 'node-styles.css')
    files.set(cssFile, nodeStylesCss)
    const appFile = join(options.outDir, 'app.tsx')
    const appSource = files.get(appFile)
    if (appSource !== undefined && !appSource.includes('./node-styles.css')) {
      files.set(appFile, `import './node-styles.css'\n${appSource}`)
    }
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
