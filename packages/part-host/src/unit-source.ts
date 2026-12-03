/**
 * One unit's source as the editor shows it: the VS Code link to the unit (at the line of its `run`
 * function), and the read behind the inline behaviour editor (path, whole source and context
 * type).
 */
import { readFileSync } from 'node:fs'
import { relative } from 'node:path'
import { createHostError, HostErrorCode } from './error-code.ts'
import { unitKey, type IProject, type IUnit } from './scan-types.ts'
import { hostErrorText } from './text.ts'
import { unitContextType } from './types-gen.ts'

/** What the inline behaviour editor shows for one unit. */
export type IUnitSourceRead = {
  /** File of the unit, relative to the project root. */
  readonly path: string
  /** Whole source text of the file. */
  readonly source: string
  /** Context type of the unit as the project types file declares it; empty when it has none. */
  readonly types: string
  /** VS Code link to the unit's `run` line, or to its file. */
  readonly sourceUrl: string
}

/**
 * `vscode://file/<abs path>` link to a source file, with `:<line>` when a line is given. The one
 * builder of editor source links: `/__part/open` and the state's unit `sourceUrl` both use it.
 */
export function vscodeFileUrl(file: string, line?: number): string {
  return line === undefined ? `vscode://file${file}` : `vscode://file${file}:${line}`
}

/** Source link of a unit: its file, at the line of its `run` function when it declares one. */
export function unitSourceUrl(unit: IUnit): string {
  /** Name of the unit's run function, if any. */
  const run = (unit.config as { readonly run?: unknown }).run
  return vscodeFileUrl(
    unit.file,
    typeof run === 'string' ? unit.exportLocs?.get(run)?.line : undefined
  )
}

/**
 * Reads unit `kind`/`id` of `project` for the inline behaviour editor. Throws
 * `EDIT_TARGET_NOT_FOUND` when the project has no such unit.
 */
export function readUnitSource(
  projectRoot: string,
  project: IProject,
  kind: string,
  id: string
): IUnitSourceRead {
  /** Scanned unit. */
  const unit = project.units.get(unitKey(kind, id))
  if (unit === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound(kind, id)
    )
  }
  return {
    path: relative(projectRoot, unit.file),
    source: readFileSync(unit.file, 'utf8'),
    types: unitContextType(project, kind, id),
    sourceUrl: unitSourceUrl(unit)
  }
}

/** Status and JSON body of a `GET /__part/unit-source` answer. */
export type IUnitSourceAnswer = {
  readonly status: 200 | 404
  readonly body: Readonly<Record<string, unknown>>
}

/**
 * Answer of `GET /__part/unit-source?kind=&id=`, the same for every dev server: 200 with `ok` and
 * the unit's read, or 404 with the coded error for a unit the project does not have.
 */
export function unitSourceAnswer(
  projectRoot: string,
  project: IProject,
  kind: string,
  id: string
): IUnitSourceAnswer {
  try {
    return { status: 200, body: { ok: true, ...readUnitSource(projectRoot, project, kind, id) } }
  } catch (error) {
    return {
      status: 404,
      body: {
        ok: false,
        code: (error as { readonly code?: string }).code ?? HostErrorCode.EDIT_TARGET_NOT_FOUND,
        error: error instanceof Error ? error.message : String(error)
      }
    }
  }
}
