/**
 * Framework-agnostic codegen target contract & incremental file writer
 * (`@migaia/part-host/codegen`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { ICodegenGraph } from './graph.ts'
import type { ICodegenProject } from './scan.ts'

/** Options passed to `IGenerateTarget.emit`. */
export type IGenerateOptions = {
  /** Output directory (e.g. `.generated` or `.generated/studio`). */
  readonly outDir: string
  /** Dev mode preserves `data-node`/`data-part` markers; prod strips them. */
  readonly dev: boolean
  /** Optional runtime module specifier override (defaults to `@migaia/part-runtime`). */
  readonly runtimeCoreSpecifier?: string
  /** Optional React runtime specifier override (defaults to `@migaia/part-plugin-react/runtime`). */
  readonly runtimeReactSpecifier?: string
}

/** Target interface implemented by `@migaia/part-plugin-react` (and future targets such as Vue). */
export type IGenerateTarget = {
  readonly name: string
  emit(
    project: ICodegenProject,
    graph: ICodegenGraph,
    options: IGenerateOptions
  ): ReadonlyMap<string, string>
}

/** Writes one file only when its contents changed (keeps Vite HMR targeted to edited pages). */
function writeIfChanged(file: string, content: string): boolean {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return false
  mkdirSync(dirname(file), { recursive: true })
  writeFileSync(file, content)
  return true
}

/** Runs `target.emit(...)` and writes only changed files, returning the written paths. */
export function generateCode(
  project: ICodegenProject,
  graph: ICodegenGraph,
  target: IGenerateTarget,
  options: IGenerateOptions
): string[] {
  /** Files emitted by the target. */
  const emitted = target.emit(project, graph, options)
  /** Subset of files actually rewritten on disk. */
  const written: string[] = []
  for (const [file, content] of emitted) {
    if (writeIfChanged(file, content)) written.push(file)
  }
  return written
}
