/**
 * Window keyboard shortcuts of the studio shell: which key does what, and the listener that reports
 * them while the shell is mounted.
 */

/** Shortcut callback bag kept current via ref. */
export type IShortcutHandlers = {
  readonly onUndo?: () => void
  readonly onRedo?: () => void
  readonly onEscape?: (id: string) => void
  /** Runs a node action on the selected node. */
  readonly onAction?: (action: string) => void
  /** Switches the canvas mode: `select` or `drag`. */
  readonly onMode?: (mode: string) => void
  /** Node actions the selected node allows; keys of other actions do nothing. */
  readonly nodeActions?: readonly string[]
}

/** True when a keyboard event originated inside a text input control. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
}

/** Elements that use letter, arrow and delete keys themselves while they hold the focus. */
const KEY_OWNERS =
  '[role="dialog"],[role="alertdialog"],[role="menu"],[role="listbox"],[role="combobox"]'

/** True when a keyboard event originated inside a popup or a select, which read keys themselves. */
function isKeyOwnerTarget(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest(KEY_OWNERS) !== null
}

/** Key event fields the shell shortcuts depend on; `editable` is true inside a text control. */
export type IShellKeyEvent = {
  readonly key: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly altKey: boolean
  readonly defaultPrevented: boolean
  readonly editable: boolean
}

/** Node actions with a key, named as the editor's node menu names them. */
type INodeAction = 'delete' | 'duplicate' | 'move-up' | 'move-down' | 'wrap-fragment'

/** Canvas modes with a key. */
type ICanvasMode = 'select' | 'drag'

/** Node action of a key pressed with no modifier. */
const PLAIN_ACTIONS: ReadonlyMap<string, INodeAction | ICanvasMode> = new Map([
  ['delete', 'delete'],
  ['backspace', 'delete'],
  ['v', 'select'],
  ['h', 'drag']
] as const)

/** Node action of a key pressed with Command or Control. */
const COMMAND_ACTIONS: ReadonlyMap<string, INodeAction> = new Map([
  ['d', 'duplicate'],
  ['g', 'wrap-fragment']
] as const)

/** Node action of a key pressed with Option or Alt. */
const ALT_ACTIONS: ReadonlyMap<string, INodeAction> = new Map([
  ['arrowup', 'move-up'],
  ['arrowdown', 'move-down']
] as const)

/** Node action or canvas mode of a key event, by the one modifier it holds. */
function nodeShortcutOf(event: IShellKeyEvent): INodeAction | ICanvasMode | undefined {
  if (event.defaultPrevented || event.shiftKey) return undefined
  /** Key name without case, so caps lock changes nothing. */
  const key = event.key.toLowerCase()
  /** Command on a Mac, Control elsewhere. */
  const command = event.metaKey || event.ctrlKey
  if (command) return event.altKey ? undefined : COMMAND_ACTIONS.get(key)
  return (event.altKey ? ALT_ACTIONS : PLAIN_ACTIONS).get(key)
}

/**
 * Shortcut a key event triggers: undo, redo, the Escape that clears the selection, a node action or
 * a canvas mode. Keys typed in text controls trigger none, and neither does an Escape that a popup
 * already used to close itself (it calls `preventDefault`), so closing a select list keeps the
 * selection.
 */
export function shellShortcutOf(
  event: IShellKeyEvent
): 'undo' | 'redo' | 'escape' | INodeAction | ICanvasMode | undefined {
  if (event.editable) return undefined
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z')
    return event.shiftKey ? 'redo' : 'undo'
  if (event.key === 'Escape' && !event.defaultPrevented) return 'escape'
  return nodeShortcutOf(event)
}

/** Window keyboard shortcut binding with symmetric attach/detach lifecycle. */
export class StudioShortcutBinding {
  /** Ref holding the latest React event handler props. */
  readonly #ref: { readonly current: IShortcutHandlers }

  /** Attaches the keydown listener to `window`. */
  constructor(ref: { readonly current: IShortcutHandlers }) {
    this.#ref = ref
    window.addEventListener('keydown', this.#onKeyDown)
  }

  /** Dispatches shortcuts outside editable inputs. */
  readonly #onKeyDown = (event: KeyboardEvent): void => {
    /** Shortcut the key event triggers. */
    const shortcut = shellShortcutOf({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      altKey: event.altKey,
      defaultPrevented: event.defaultPrevented,
      editable: isEditableTarget(event.target)
    })
    if (shortcut === 'undo' || shortcut === 'redo') event.preventDefault()
    if (shortcut === 'undo') this.#ref.current.onUndo?.()
    else if (shortcut === 'redo') this.#ref.current.onRedo?.()
    else if (shortcut === 'escape') this.#ref.current.onEscape?.('')
    else if (shortcut !== undefined && !isKeyOwnerTarget(event.target))
      this.#runNodeShortcut(shortcut, event)
  }

  /** Switches the canvas mode, or runs a node action when the selected node allows it. */
  #runNodeShortcut(shortcut: INodeAction | ICanvasMode, event: KeyboardEvent): void {
    if (shortcut === 'select' || shortcut === 'drag') {
      this.#ref.current.onMode?.(shortcut)
      return
    }
    // Command D and G are browser shortcuts too, so they stay out of the browser either way.
    event.preventDefault()
    if (this.#ref.current.nodeActions?.includes(shortcut) === true)
      this.#ref.current.onAction?.(shortcut)
  }

  /** Removes the keydown listener from `window`. */
  readonly detach = (): void => {
    window.removeEventListener('keydown', this.#onKeyDown)
  }
}
