/**
 * Structure menu of an outline node row: move up and down among siblings, duplicate, wrap as a
 * fragment, multi-select and delete, with their shortcut marks and what the node and project
 * allow.
 */
import { defineHelper } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { IOutlineEntry } from './outline-rows.ts'

/** Message catalog of one UI locale. */
type ICatalog = (typeof studioMessages)[keyof typeof studioMessages]

/** What a node row menu depends on beyond its entry. */
export type IMenuContext = {
  readonly catalog: ICatalog
  readonly readOnly: boolean
  readonly multi: boolean
  readonly rootId: string
}

/** Shortcut marks shown in the structure menu, and the mark of an active mode. */
const MENU_MARKS = {
  moveUp: '⌥↑',
  moveDown: '⌥↓',
  duplicate: '⌘D',
  wrap: '⌘G',
  multi: '⇧',
  delete: '⌫',
  active: '✓ '
} as const

/** One structure menu entry, in the `shadcn:context-menu` item form. */
export type IMenuItem = {
  readonly value: string
  readonly label?: string
  readonly shortcut?: string
  readonly disabled?: boolean
  readonly destructive?: boolean
  readonly separator?: boolean
}

/** Structure menu of node entry `entry`. */
export function menuItems(entry: IOutlineEntry & { readonly kind: 'node' }, ctx: IMenuContext) {
  /** True when the node cannot be copied, wrapped or deleted. */
  const blocked = ctx.readOnly || entry.node.id === ctx.rootId
  /** Localized messages. */
  const t = ctx.catalog
  /** Multi-select label, marked while the mode is on. */
  const multi = ctx.multi ? `${MENU_MARKS.active}${t.multiSelect}` : t.multiSelect
  /** Menu entries in menu order. */
  const items: IMenuItem[] = [
    {
      value: 'move-up',
      label: t.moveUp,
      shortcut: MENU_MARKS.moveUp,
      disabled: ctx.readOnly || entry.index <= 0
    },
    {
      value: 'move-down',
      label: t.moveDown,
      shortcut: MENU_MARKS.moveDown,
      disabled: ctx.readOnly || entry.index < 0 || entry.index >= entry.count - 1
    },
    { value: 'duplicate', label: t.duplicate, shortcut: MENU_MARKS.duplicate, disabled: blocked },
    {
      value: 'wrap-fragment',
      label: t.wrapAsFragment,
      shortcut: MENU_MARKS.wrap,
      disabled: blocked
    },
    { value: 'separator', separator: true },
    { value: 'multi-select', label: multi, shortcut: MENU_MARKS.multi, disabled: ctx.readOnly },
    {
      value: 'delete',
      label: t.deleteNode,
      shortcut: MENU_MARKS.delete,
      disabled: blocked,
      destructive: true
    }
  ]
  return items
}

export default defineHelper({})
