/**
 * Page field editor (`set-page`): writes or deletes one top-level field of `pages/<id>.json` and
 * returns the replaced value for undo. The page tree (`root`) belongs to the tree commands and the
 * page id to `rename`, so neither is a page field here.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { cloneJson, requireString } from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { LAYOUT_PAGE_PREFIX } from './node-layout.ts'
import { hostErrorText } from './text.ts'

/**
 * Top-level page fields `set-page` may write. Every other key of a page file (`id`, `root`) has its
 * own command; the studio page settings panel and agents read this one list.
 */
export const PAGE_FIELDS = {
  route: 'route',
  title: 'title',
  document: 'document',
  guard: 'guard',
  leaveGuard: 'leaveGuard',
  layout: 'layout',
  layoutProps: 'layoutProps',
  layoutSlots: 'layoutSlots',
  onMount: 'onMount',
  lazy: 'lazy',
  loader: 'loader',
  action: 'action',
  scroll: 'scroll',
  prefetch: 'prefetch',
  redirect: 'redirect',
  parent: 'parent'
} as const

/** One page field `set-page` may write. */
export type IPageField = keyof typeof PAGE_FIELDS

/** Result of one `set-page` edit. */
export type ISetPageResult = {
  readonly ok: true
  readonly command: 'set-page'
  readonly page: string
  readonly file: string
  readonly files: readonly string[]
  /** Value the field held before the edit, for undo; absent when the field was not set. */
  readonly previousValue?: unknown
}

/** Reads and validates the `field` of a `set-page` payload against `PAGE_FIELDS`. */
function requirePageField(payload: Readonly<Record<string, unknown>>): IPageField {
  /** Requested field name. */
  const field = requireString(payload, 'field', 'set-page')
  if (!Object.hasOwn(PAGE_FIELDS, field)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        'set-page',
        `unsupported page field "${field}"; expected one of: ${Object.keys(PAGE_FIELDS).join(', ')}`
      )
    )
  }
  return field as IPageField
}

/** Resolves the page file of a `set-page` payload; a layout tree or unknown page is refused. */
function requirePageFile(projectRoot: string, pageId: string): string {
  if (pageId.startsWith(LAYOUT_PAGE_PREFIX)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-page', `"${pageId}" is a layout, not a page`)
    )
  }
  /** Absolute page file path. */
  const file = join(projectRoot, 'pages', `${pageId}.json`)
  if (!existsSync(file)) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('page', pageId)
    )
  }
  return file
}

/**
 * Executes `set-page` (`{ page, field, value }`): `value: null` (or absent) deletes the field.
 * Validation happens before any write, so a refused edit leaves the file unchanged.
 */
export function executeSetPage(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): ISetPageResult {
  /** Target page id. */
  const pageId = requireString(payload, 'page', 'set-page')
  /** Field to write. */
  const field = requirePageField(payload)
  /** Page file path. */
  const file = requirePageFile(projectRoot, pageId)
  /** Parsed page document. */
  let page: Record<string, unknown>
  try {
    page = JSON.parse(readFileSync(file, 'utf8')) as Record<string, unknown>
  } catch (error) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(file, 'invalid page JSON'),
      error
    )
  }
  /** Replaced value, for undo; `undefined` when the field was not set. */
  const previousValue = page[field] === undefined ? undefined : cloneJson(page[field])
  if (payload.value === undefined || payload.value === null) delete page[field]
  else page[field] = cloneJson(payload.value)
  writeFileSync(file, `${JSON.stringify(page, null, 2)}\n`)
  return {
    ok: true,
    command: 'set-page',
    page: pageId,
    file,
    files: [file],
    ...(previousValue === undefined ? {} : { previousValue })
  }
}
