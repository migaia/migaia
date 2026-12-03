/**
 * Layout tree pages in the editor: while the layout designer is open the draft page is the tree of
 * a custom layout, addressed `layout:<id>` like every agent tool addresses it, or `layout:` before
 * the first save. These helpers tell such pages apart and read them back from `/__part/state`.
 */
import { defineHelper, LAYOUT_PAGE_PREFIX } from '@migaia/part-host'
import { isSlotChild, layoutSlotsOf } from '@migaia/part-plugin-studio'
import type { INode, IPage, IState, IUnit } from '../types.ts'

/** True for the draft page of a layout tree, saved or not. */
export function isLayoutPage(page: IPage | undefined): boolean {
  return page !== undefined && page.id.startsWith(LAYOUT_PAGE_PREFIX)
}

/** True for the draft page of a layout that is not saved yet: edits stay in the draft. */
export function isUnsavedLayoutPage(page: IPage | undefined): boolean {
  return page?.id === LAYOUT_PAGE_PREFIX
}

/** Layout id of a layout tree page id, or empty for any other page. */
export function layoutIdOfPage(pageId: string): string {
  return pageId.startsWith(LAYOUT_PAGE_PREFIX) ? pageId.slice(LAYOUT_PAGE_PREFIX.length) : ''
}

/** Saved layout unit `id` from the scanned state, when it holds a tree. */
export function layoutUnit(state: IState | undefined, id: string): IUnit | undefined {
  return state?.units.find((unit) => unit.kind === 'layout' && unit.id === id)
}

/** Draft page of the saved layout `id`, read from the scanned state. */
export function layoutDraftPage(state: IState | undefined, id: string): IPage | undefined {
  /** Tree root of the saved layout. */
  const root = (layoutUnit(state, id)?.config as { readonly root?: IPage['root'] } | undefined)
    ?.root
  return root === undefined ? undefined : { id: `${LAYOUT_PAGE_PREFIX}${id}`, root }
}

/**
 * Page `pageId` as the server holds it after a write: a layout tree page is read from its layout
 * unit, any other page from the scanned pages; `fallback` when neither is found.
 */
export function refreshedPage(state: IState, pageId: string, fallback: IPage): IPage {
  /** Layout id of the page, if it is a layout tree. */
  const layoutId = layoutIdOfPage(pageId)
  if (layoutId !== '') return layoutDraftPage(state, layoutId) ?? fallback
  return state.pages.find((page) => page.id === pageId) ?? fallback
}

/** Edit command that keeps the declared slots of a saved layout equal to the slots its tree places. */
export type ILayoutSlotsEdit = {
  readonly command: 'set-unit-config'
  readonly payload: Readonly<Record<string, unknown>>
}

/**
 * Slot declaration edit to send after writing `page`, when it is the tree of a saved layout;
 * `undefined` for an unsaved layout (nothing is on disk yet) or an ordinary page. Every write of a
 * saved tree (designer action, undo, redo) sends it, so the declared slots never drift from the
 * tree.
 */
export function layoutSlotsEdit(page: IPage): ILayoutSlotsEdit | undefined {
  /** Layout id of the page, if it is a saved layout tree. */
  const layoutId = layoutIdOfPage(page.id)
  if (layoutId === '') return undefined
  return {
    command: 'set-unit-config',
    payload: {
      kind: 'layout',
      id: layoutId,
      config: { slots: layoutSlotsOf(page.root as never) },
      merge: true
    }
  }
}

/**
 * True for a layout region whose children are only slot placeholders: pages fill it, so the
 * inspector does not offer container layout controls for it.
 */
export function holdsOnlySlots(node: INode): boolean {
  /** Children of the node. */
  const children = node.children ?? []
  return children.length > 0 && children.every((child) => isSlotChild(child))
}

export default defineHelper({})
