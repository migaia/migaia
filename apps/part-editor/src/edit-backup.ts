/**
 * Files a hosted edit may write, backed up before the edit runs so a failed catalog push can put
 * them back and disk never diverges from the catalog.
 */
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { LAYOUT_PAGE_PREFIX } from '@migaia/part-host'

/** Canonical project directory for each metadata unit kind supported by `POST /__part/unit`. */
export const UNIT_DIR_BY_KIND: Readonly<Record<string, string>> = {
  model: 'models',
  store: 'stores',
  derive: 'derives',
  context: 'contexts',
  resource: 'resources',
  effect: 'effects',
  hook: 'hooks',
  helper: 'helpers',
  theme: 'themes',
  layout: 'layouts',
  errors: 'errors',
  messages: 'messages'
}

/**
 * Message unit an edit writes when it names none: the catalog's default `common` unit, which a text
 * or generated label lands in when the project has no unit yet.
 */
const DEFAULT_MESSAGE_UNIT = 'common'

/**
 * Project-relative source file of an editable page id: `pages/<id>.json`, or the layout file of a
 * layout tree addressed as page `layout:<id>`.
 */
export function pageSourcePath(pageId: string): string {
  return pageId.startsWith(LAYOUT_PAGE_PREFIX)
    ? `${UNIT_DIR_BY_KIND.layout}/${pageId.slice(LAYOUT_PAGE_PREFIX.length)}.ts`
    : `pages/${pageId}.json`
}

/** Project-relative paths of the message unit source files in `projectDir`. */
function messageUnitPaths(projectDir: string): string[] {
  /** Message units directory. */
  const dir = join(projectDir, UNIT_DIR_BY_KIND.messages as string)
  if (!existsSync(dir)) return []
  return readdirSync(dir)
    .filter((entry) => entry.endsWith('.ts') || entry.endsWith('.tsx'))
    .map((entry) => `${UNIT_DIR_BY_KIND.messages}/${entry}`)
}

/**
 * Files edit command `command` with `payload` may write in `projectDir`: the page it edits, every
 * message unit (a text edit or a generated form adds messages), and the message unit it names or
 * the default one, which may not exist yet. `command` does not narrow the list: any command that
 * adds a node with a text may add a message.
 */
export function editBackupPaths(
  projectDir: string,
  command: string,
  payload: Readonly<Record<string, unknown>>
): string[] {
  /** Backed-up paths, page first. */
  const paths = typeof payload.page === 'string' ? [pageSourcePath(payload.page)] : []
  paths.push(...messageUnitPaths(projectDir))
  /** Message unit the edit names, else the default one. */
  const unitId =
    typeof payload.unitId === 'string' && payload.unitId.trim() !== ''
      ? payload.unitId.trim()
      : DEFAULT_MESSAGE_UNIT
  /** Source file of that unit. */
  const unitPath = `${UNIT_DIR_BY_KIND.messages}/${unitId}.ts`
  if (!paths.includes(unitPath)) paths.push(unitPath)
  return paths
}
