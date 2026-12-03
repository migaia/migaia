/**
 * Project-local fragment files as edit targets: `fragments/<id>.json`. Tree commands address a
 * fragment's tree as page `fragment:<id>`, and `set-unit-config` with `kind: 'fragment'` edits the
 * fragment's top-level fields (title, props, slots, ...) but never its `id` or `root`.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { requireString } from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import type { IPageNode } from './scan.ts'
import { isValidUnitId } from './scan-plugins.ts'
import { hostErrorText } from './text.ts'

/** Page-id prefix addressing a fragment's tree in tree commands (`fragment:<id>`). */
export const FRAGMENT_PAGE_PREFIX = 'fragment:'

/** Fragment fields `set-unit-config` must never write: the identity and the tree. */
const PROTECTED_FRAGMENT_FIELDS = {
  id: 'id',
  root: 'root'
} as const

/** Parsed fragment file with its path. */
export type IFragmentFileTarget = {
  readonly file: string
  readonly definition: Record<string, unknown> & { root: IPageNode }
}

/** Path of the project-local fragment file `fragments/<id>.json`. */
export function fragmentFilePath(projectRoot: string, id: string): string {
  return join(projectRoot, 'fragments', `${id}.json`)
}

/**
 * Opens `fragments/<id>.json`. Throws `FRAGMENT_READ_ONLY` for a library or plugin fragment,
 * `EDIT_TARGET_NOT_FOUND` for an invalid id or a missing file, `PARSE_FAILED` for invalid JSON or a
 * file without a `root` object.
 */
export function openFragmentFile(projectRoot: string, id: string): IFragmentFileTarget {
  if (id.includes(':')) {
    // Only a library or plugin fragment has a qualified `<source>:<id>` id.
    throw createHostError(HostErrorCode.FRAGMENT_READ_ONLY, hostErrorText.fragmentReadOnly(id))
  }
  /** Fragment file path. */
  const file = fragmentFilePath(projectRoot, id)
  if (!isValidUnitId(id) || !existsSync(file)) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('fragment', id)
    )
  }
  /** Parsed fragment definition. */
  let definition: Record<string, unknown>
  try {
    definition = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch (error) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(file, 'invalid fragment JSON'),
      error
    )
  }
  if (definition.root === null || typeof definition.root !== 'object') {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(file, 'fragment has no root node')
    )
  }
  return { file, definition: definition as IFragmentFileTarget['definition'] }
}

/** Writes a fragment definition back as formatted JSON. */
export function writeFragmentFile(
  file: string,
  definition: Readonly<Record<string, unknown>>
): void {
  writeFileSync(file, `${JSON.stringify(definition, null, 2)}\n`)
}

/** Refuses an extract whose fragment id is invalid or already taken, before anything is written. */
export function assertFragmentIdFree(projectRoot: string, id: string): void {
  if (!isValidUnitId(id) || existsSync(fragmentFilePath(projectRoot, id))) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'wrap-fragment',
        isValidUnitId(id) ? `fragment "${id}" already exists` : `invalid fragment id "${id}"`
      )
    )
  }
}

/**
 * Executes `set-unit-config` for `kind: 'fragment'`: replaces (or with `merge: true`
 * shallow-merges) the fragment's top-level fields; a `null` value deletes a field. `id` and `root`
 * are refused.
 */
export function executeSetFragmentConfig(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): {
  readonly ok: true
  readonly command: 'set-unit-config'
  readonly kind: 'fragment'
  readonly id: string
  readonly file: string
  readonly files: readonly string[]
} {
  /** Fragment id. */
  const id = requireString(payload, 'id', 'set-unit-config')
  /** Incoming top-level fields. */
  const config = payload.config
  if (config === null || typeof config !== 'object' || Array.isArray(config)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-unit-config', 'missing required object "config"')
    )
  }
  for (const field of Object.keys(PROTECTED_FRAGMENT_FIELDS)) {
    if (Object.hasOwn(config, field)) {
      throw createHostError(
        HostErrorCode.EDIT_INVALID_COMMAND,
        hostErrorText.editInvalidCommand('set-unit-config', `a fragment's "${field}" is not config`)
      )
    }
  }
  /** Opened fragment file. */
  const { file, definition } = openFragmentFile(projectRoot, id)
  /** Next definition: kept identity and tree, then old (when merging) and new fields. */
  const next: Record<string, unknown> =
    payload.merge === true ? { ...definition } : { id: definition.id }
  for (const [field, value] of Object.entries(config)) {
    if (value === null) delete next[field]
    else next[field] = value
  }
  next.root = definition.root
  writeFragmentFile(file, next)
  return { ok: true, command: 'set-unit-config', kind: 'fragment', id, file, files: [file] }
}
