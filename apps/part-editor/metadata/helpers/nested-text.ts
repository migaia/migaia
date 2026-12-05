/**
 * Literal text of an unsaved layout: the layout file does not exist yet, so a text has no catalog
 * to go to. A prop or aria text stays a `{ zh, en }` pair, which saving the layout moves to the
 * catalog. A text nested in a prop value (a column header) is not moved, so it is kept as a plain
 * string in the editor's language (the other language when that one is blank), as a step text is.
 */
import { defineHelper } from '@migaia/part-host'
import { locate } from './tree.ts'
import type { IPage } from '../types.ts'

/** A prop or aria text edit, with the path from the prop value to a nested text. */
export type INestedTextEdit = {
  readonly kind: 'prop' | 'aria' | 'step'
  readonly name: string
  readonly path?: readonly (string | number)[]
  readonly zh: string
  readonly en: string
}

/**
 * Value of prop `edit.name` of node `nodeId` with the text in `locale` at `edit.path`; undefined
 * when the path does not reach an object or array in the value. The page is not changed.
 */
function propWithNestedText(
  page: IPage,
  nodeId: string,
  edit: INestedTextEdit,
  locale: 'en' | 'zh'
): unknown {
  /** Copy of the prop value, changed only at the path. */
  const value: unknown = structuredClone(locate(page.root, nodeId)?.node.props?.[edit.name])
  /** Path from the value to the text. */
  const path = edit.path ?? []
  /** Current value along the path. */
  let holder: unknown = value
  for (let i = 0; i < path.length - 1; i++) {
    holder =
      holder !== null && typeof holder === 'object'
        ? (holder as Record<string | number, unknown>)[path[i] as string | number]
        : undefined
  }
  if (path.length === 0 || holder === null || typeof holder !== 'object') return undefined
  ;(holder as Record<string | number, unknown>)[path[path.length - 1] as string | number] =
    edit[locale] || edit[locale === 'zh' ? 'en' : 'zh']
  return value
}

/**
 * Literal value an unsaved layout stores for a prop or aria text: the `{ zh, en }` pair, or for a
 * text nested in a prop value the whole prop value with the plain text at its path; undefined when
 * the path does not reach into the value.
 */
export function literalTextValue(
  page: IPage,
  nodeId: string,
  edit: INestedTextEdit,
  locale: 'en' | 'zh'
): unknown {
  return edit.kind === 'prop' && edit.path !== undefined
    ? propWithNestedText(page, nodeId, edit, locale)
    : { zh: edit.zh, en: edit.en }
}

export default defineHelper({})
