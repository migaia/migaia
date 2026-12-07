/**
 * Unit source editor (`set-unit-source`): replaces the whole source file of an effect, derive or
 * other unit after the scanner's static reader accepts the new text, and returns the old text for
 * undo. Every check runs before the write, so a refused source leaves the file unchanged.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { parseSync } from 'oxc-parser'
import { requireString } from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { DEFINE_OF } from './scan-plugins.ts'
import { readModuleSource, type IModuleFacts } from './static-read.ts'
import { hostErrorText } from './text.ts'
import { resolveUnitSourceFile, UNIT_KIND_TO_FOLDER } from './unit-files.ts'

/**
 * Config keys whose string value names an export of the same module: `run` of an effect, `compute`
 * of a derive, `initial` and `reducer` of a store.
 */
const EXPORT_NAME_KEYS = {
  run: 'run',
  compute: 'compute',
  initial: 'initial',
  reducer: 'reducer'
} as const

/** Result of one `set-unit-source` edit. */
export type ISetUnitSourceResult = {
  readonly ok: true
  readonly command: 'set-unit-source'
  readonly kind: string
  readonly id: string
  readonly file: string
  readonly files: readonly string[]
  /** Whole source text before the edit, for undo. */
  readonly previousValue: string
}

/** Converts a 0-based character offset of `source` into a 1-based line and column. */
function lineColumnAt(source: string, offset: number): { line: number; column: number } {
  /** 1-based line of the offset. */
  let line = 1
  /** Offset where the current line starts. */
  let lineStart = 0
  for (let i = 0; i < offset && i < source.length; i += 1) {
    if (source.charCodeAt(i) === 10) {
      line += 1
      lineStart = i + 1
    }
  }
  return { line, column: offset - lineStart + 1 }
}

/** Throws a coded `PARSE_FAILED` naming the first syntax error's line and column, if any. */
function assertParses(file: string, source: string): void {
  /** Parser diagnostics of the new source. */
  const { errors } = parseSync(file, source)
  if (errors.length === 0) return
  /** First diagnostic. */
  const first = errors[0] as { message: string; labels?: readonly { start: number }[] }
  /** Position of the first labelled span, or the file start. */
  const at = lineColumnAt(source, first.labels?.[0]?.start ?? 0)
  throw createHostError(
    HostErrorCode.PARSE_FAILED,
    hostErrorText.parseFailed(file, `${first.message} (line ${at.line}, column ${at.column})`)
  )
}

/** Refuses a module whose default export is not the `defineXXX` call of `kind`. */
function assertDefineKind(kind: string, facts: IModuleFacts): void {
  /** Factory the unit kind must call. */
  const expected = DEFINE_OF[kind]
  if (facts.define?.callee === expected) return
  throw createHostError(
    HostErrorCode.EDIT_INVALID_COMMAND,
    hostErrorText.editInvalidCommand(
      'set-unit-source',
      `default export must call ${expected}(...), found ${facts.define?.callee ?? 'none'}`
    )
  )
}

/**
 * Refuses `config` when its `run`/`compute`/`initial`/`reducer` names something `exports` does not
 * hold, with `EDIT_INVALID_COMMAND` of `command`; shared by source and settings edits.
 */
export function assertConfigExports(
  command: string,
  config: Readonly<Record<string, unknown>>,
  exports: ReadonlySet<string>
): void {
  // Bounded: EXPORT_NAME_KEYS is a fixed 4-entry `as const` table.
  for (const key of Object.keys(EXPORT_NAME_KEYS)) {
    /** Export the key names. */
    const name = config[key]
    if (typeof name === 'string' && !exports.has(name)) {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand(command, hostErrorText.configExportMissing(key, name))
      )
    }
  }
}

/**
 * Executes `set-unit-source` (`{ kind, id, source }`) for every kind `set-unit-config` supports.
 * Unknown kinds are `EDIT_INVALID_COMMAND`, missing units `EDIT_TARGET_NOT_FOUND`.
 */
export function executeSetUnitSource(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): ISetUnitSourceResult {
  /** Unit kind. */
  const kind = requireString(payload, 'kind', 'set-unit-source')
  /** Unit id. */
  const id = requireString(payload, 'id', 'set-unit-source')
  /** New whole source text. */
  const source = requireString(payload, 'source', 'set-unit-source')
  if (!Object.hasOwn(UNIT_KIND_TO_FOLDER, kind) || DEFINE_OF[kind] === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-unit-source', `unsupported unit kind "${kind}"`)
    )
  }
  /** Existing unit file. */
  const file = resolveUnitSourceFile(projectRoot, kind, id)
  if (file === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound(kind, id)
    )
  }
  assertParses(file, source)
  /** Static facts of the new source. */
  const facts = readModuleSource(file, source)
  assertDefineKind(kind, facts)
  assertConfigExports('set-unit-source', facts.define?.config ?? {}, facts.exports)
  /** Source before the edit. */
  const previousValue = readFileSync(file, 'utf8')
  writeFileSync(file, source)
  return { ok: true, command: 'set-unit-source', kind, id, file, files: [file], previousValue }
}
