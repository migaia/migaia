/**
 * Unit source files on disk: where each unit kind lives, how a unit id resolves to its file, and
 * the layout tree a `layout:<id>` page address names. Shared by the edit commands, the message
 * edits and hosts that write a whole layout tree back (the editor's page snapshot write).
 */
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { createHostError, HostErrorCode } from './error-code.ts'
import { LAYOUT_PAGE_PREFIX } from './node-layout.ts'
import { isValidUnitId } from './scan-plugins.ts'
import type { IPageNode } from './scan-types.ts'
import { hostErrorText } from './text.ts'
import { LayoutTreeSource } from './tree-rewrite.ts'

/** Mapping from unit kind to project subdirectory. */
export const UNIT_KIND_TO_FOLDER: Readonly<Record<string, string>> = {
  store: 'stores',
  derive: 'derives',
  resource: 'resources',
  effect: 'effects',
  errors: 'errors',
  context: 'contexts',
  model: 'models',
  hook: 'hooks',
  helper: 'helpers',
  messages: 'messages',
  layout: 'layouts',
  theme: 'themes',
  flow: 'flows',
  part: 'parts'
}

/**
 * Resolves an existing unit file path under `<projectRoot>/<folder>/<id>` (`.ts`, `.tsx`, or folder
 * `index`), or `undefined` when the kind is unknown or no file exists.
 */
export function resolveUnitSourceFile(
  projectRoot: string,
  kind: string,
  id: string
): string | undefined {
  /** Subdirectory for this unit kind. */
  const folder = UNIT_KIND_TO_FOLDER[kind]
  if (folder === undefined) return undefined
  /** Candidate file locations matching scanner conventions. */
  const candidates = [
    join(projectRoot, folder, `${id}.ts`),
    join(projectRoot, folder, `${id}.tsx`),
    join(projectRoot, folder, id, 'index.tsx'),
    join(projectRoot, folder, id, 'index.ts')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/** Layout tree addressed as page `layout:<id>`: its source file and parsed tree literal. */
export type ILayoutTreeTarget = {
  readonly file: string
  readonly source: LayoutTreeSource
}

/**
 * Opens the metadata tree of the layout addressed as page `pageId` (`layout:<id>`). Throws
 * `EDIT_TARGET_NOT_FOUND` for an id that is not a unit id (so the path stays in `layouts/`), an
 * unknown layout, or a component layout without a tree.
 */
export function openLayoutTreePage(projectRoot: string, pageId: string): ILayoutTreeTarget {
  /** Layout unit id. */
  const layoutId = pageId.slice(LAYOUT_PAGE_PREFIX.length)
  /** Layout source file. */
  const file = isValidUnitId(layoutId)
    ? resolveUnitSourceFile(projectRoot, 'layout', layoutId)
    : undefined
  /** Parsed layout tree literal; absent for a component layout. */
  const source = file === undefined ? undefined : LayoutTreeSource.open(file)
  if (file === undefined || source === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('layout', layoutId)
    )
  }
  return { file, source }
}

/**
 * Replaces the whole tree of the layout addressed as page `pageId` with `root`, rewriting only the
 * literal text that differs. Returns the written file. Throws like `openLayoutTreePage`.
 */
export function writeLayoutTreeRoot(projectRoot: string, pageId: string, root: IPageNode): string {
  /** Opened layout tree. */
  const target = openLayoutTreePage(projectRoot, pageId)
  target.source.write(root)
  return target.file
}
