/**
 * Shared right-click node context menu (`role="menu"`) used by both `StudioOutline` and
 * `StudioCanvas` for node structure operations (Move Up, Move Down, Duplicate, Wrap as Fragment,
 * Delete, and Multi-Select) with Escape and outside-click dismissal.
 */
import { useEffect, useRef, useState, type ReactElement } from 'react'
import { normalizeUiLocale } from '@migaia/part-host'
import { FragmentSaveDialog } from './fragment-save-dialog.tsx'
import { studioMessages } from './messages.ts'
import type { IStructureAction } from './types-ext.ts'

/** Props accepted by `NodeContextMenu`. */
export type INodeContextMenuProps = {
  /** Whether the context menu is currently visible. */
  readonly open: boolean
  /** Viewport X coordinate in pixels where the menu opens. */
  readonly x: number
  /** Viewport Y coordinate in pixels where the menu opens. */
  readonly y: number
  /** Whether the target node can move earlier among siblings. */
  readonly canMoveUp: boolean
  /** Whether the target node can move later among siblings. */
  readonly canMoveDown: boolean
  /** Whether the target node is the immutable page root. */
  readonly isRoot: boolean
  /** Whether the project is read-only. */
  readonly readOnly: boolean
  /** Whether multi-select batch mode is currently enabled. */
  readonly multiSelectMode?: boolean
  /** Active UI locale (`en` | `zh`). */
  readonly locale?: string
  /** Dispatches a structure mutation or multi-select toggle. */
  readonly onAction?: (action: IStructureAction) => void
  /** Deletes the target node from the page tree. */
  readonly onDelete?: () => void
  /** Closes the context menu. */
  readonly onClose: () => void
}

/** Window dismiss listener binding for Escape key and outside pointerdown clicks. */
class ContextMenuDismissBinding {
  /** Ref pointing to the menu DOM container. */
  readonly #menuRef: { readonly current: HTMLDivElement | null }
  /** Ref pointing to the latest close callback. */
  readonly #closeRef: { readonly current: () => void }

  /** Attaches capture-phase Escape and outside-click listeners to `window`. */
  constructor(
    menuRef: { readonly current: HTMLDivElement | null },
    closeRef: { readonly current: () => void }
  ) {
    this.#menuRef = menuRef
    this.#closeRef = closeRef
    window.addEventListener('keydown', this.#onKeyDown, true)
    window.addEventListener('pointerdown', this.#onPointerDown)
  }

  /** Closes the menu when Escape is pressed without leaking to global deselect shortcuts. */
  readonly #onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return
    event.preventDefault()
    event.stopPropagation()
    event.stopImmediatePropagation()
    this.#closeRef.current()
  }

  /** Closes the menu when clicking outside its container element. */
  readonly #onPointerDown = (event: PointerEvent): void => {
    const el = this.#menuRef.current
    if (el && event.target instanceof Node && el.contains(event.target)) return
    this.#closeRef.current()
  }

  /** Detaches all window listeners on cleanup. */
  readonly detach = (): void => {
    window.removeEventListener('keydown', this.#onKeyDown, true)
    window.removeEventListener('pointerdown', this.#onPointerDown)
  }
}

/** Clamps a floating menu coordinate inside the current browser viewport. */
function clampCoord(pos: number, maxSize: number, menuSize: number): number {
  if (maxSize <= 0) return pos
  return Math.max(8, Math.min(pos, maxSize - menuSize - 8))
}

/** Size the menu clamps for while it lists its entries, in pixels. */
const MENU_SIZE = { width: 184, height: 224 } as const

/** Size the menu clamps for while it shows the save dialog (`w-72` plus padding), in pixels. */
const DIALOG_MENU_SIZE = { width: 298, height: 320 } as const

/** One clickable menu item row inside `NodeContextMenu`. */
function ContextMenuRow(props: {
  readonly action: string
  readonly label: string
  readonly shortcut: string
  readonly disabled: boolean
  readonly destructive?: boolean
  readonly active?: boolean
  readonly onSelect: () => void
}): ReactElement {
  const tone = props.destructive
    ? 'text-destructive hover:bg-destructive/10'
    : props.active
      ? 'bg-secondary text-foreground font-medium'
      : 'text-popover-foreground hover:bg-accent hover:text-accent-foreground'
  return (
    <button
      type="button"
      role="menuitem"
      data-action={props.action}
      disabled={props.disabled}
      onClick={() => {
        if (!props.disabled) props.onSelect()
      }}
      className={`flex w-full items-center justify-between gap-4 rounded px-2.5 py-1.5 text-left text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${tone}`}
    >
      <span>{props.label}</span>
      <kbd className="font-mono text-[10px] text-muted-foreground">{props.shortcut}</kbd>
    </button>
  )
}

/** Floating right-click context menu for node structure operations. */
export function NodeContextMenu(props: INodeContextMenuProps): ReactElement | null {
  /** Menu container ref used for outside-click hit detection. */
  const menuRef = useRef<HTMLDivElement | null>(null)
  /** Latest close callback kept current without rebinding listeners. */
  const closeRef = useRef(props.onClose)
  closeRef.current = props.onClose
  /** True while the menu shows the save-as-fragment dialog in place of its entries. */
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!props.open) return undefined
    return new ContextMenuDismissBinding(menuRef, closeRef).detach
  }, [props.open])

  // A closed menu forgets an unfinished save dialog.
  useEffect(() => {
    if (!props.open) setSaving(false)
  }, [props.open])

  if (!props.open) return null

  const catalog = studioMessages[normalizeUiLocale(props.locale)]
  const viewW = typeof window !== 'undefined' ? window.innerWidth : 1440
  const viewH = typeof window !== 'undefined' ? window.innerHeight : 900
  /** Size the menu occupies in its current content. */
  const size = saving ? DIALOG_MENU_SIZE : MENU_SIZE
  const left = clampCoord(props.x, viewW, size.width)
  const top = clampCoord(props.y, viewH, size.height)
  const mutateBlocked = props.readOnly || props.isRoot

  return (
    <div
      ref={menuRef}
      role="menu"
      data-testid="node-context-menu"
      style={{ left, top }}
      className="fixed z-50 flex min-w-[176px] flex-col gap-0.5 rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-lg"
    >
      {saving ? (
        <FragmentSaveDialog
          msg={catalog}
          placement="inline"
          onCancel={() => props.onClose()}
          onConfirm={(fragmentId, title) => {
            props.onAction?.({ op: 'save-fragment', fragmentId, title })
            props.onClose()
          }}
        />
      ) : (
        <>
          <ContextMenuRow
            action="move-up"
            label={catalog.moveUp}
            shortcut="⌥↑"
            disabled={props.readOnly || !props.canMoveUp}
            onSelect={() => {
              props.onAction?.({ op: 'move', delta: -1 })
              props.onClose()
            }}
          />
          <ContextMenuRow
            action="move-down"
            label={catalog.moveDown}
            shortcut="⌥↓"
            disabled={props.readOnly || !props.canMoveDown}
            onSelect={() => {
              props.onAction?.({ op: 'move', delta: 1 })
              props.onClose()
            }}
          />
          <ContextMenuRow
            action="duplicate"
            label={catalog.duplicate}
            shortcut="⌘D"
            disabled={mutateBlocked}
            onSelect={() => {
              props.onAction?.({ op: 'copy' })
              props.onClose()
            }}
          />
          <ContextMenuRow
            action="wrap-fragment"
            label={catalog.wrapAsFragment}
            shortcut="⌘G"
            disabled={mutateBlocked}
            onSelect={() => setSaving(true)}
          />
          <div role="separator" className="my-0.5 h-px bg-border" />
          <ContextMenuRow
            action="multi-select"
            label={catalog.multiSelect}
            shortcut="⇧"
            disabled={props.readOnly}
            active={props.multiSelectMode}
            onSelect={() => {
              props.onAction?.({ op: 'toggle-multi-select' })
              props.onClose()
            }}
          />
          <ContextMenuRow
            action="delete"
            label={catalog.deleteNode}
            shortcut="⌫"
            disabled={mutateBlocked}
            destructive
            onSelect={() => {
              props.onDelete?.()
              props.onClose()
            }}
          />
        </>
      )}
    </div>
  )
}
