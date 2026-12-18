/**
 * Window keyboard shortcuts of the studio shell: the listener that reports them while the shell is
 * mounted. Which key does what comes from the `keys` prop, a rules unit of the project.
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
  /** Which key does what; without it the shell has no shortcuts. */
  readonly keys?: IShellKeys
}

/** True when a keyboard event originated inside a text input control. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
}

/** True when a keyboard event started inside an element matching `selector`. */
function isInside(target: EventTarget | null, selector: string): boolean {
  return target instanceof HTMLElement && target.closest(selector) !== null
}

/**
 * Keys of the shell, as a rules unit holds them. A key is written `mod+shift+z`: `mod` is Command
 * on a Mac and Control elsewhere, and the key name comes last.
 */
export type IShellKeys = {
  readonly history: { readonly undo: readonly string[]; readonly redo: readonly string[] }
  readonly selection: { readonly clear: readonly string[] }
  /** Keys by node action, named as the node menu names them. */
  readonly node: Readonly<Record<string, readonly string[]>>
  /** Keys by canvas mode. */
  readonly mode: Readonly<Record<string, readonly string[]>>
  /** Selector of popups that read letter, arrow and delete keys themselves. */
  readonly ownKeysInside: string
}

/** What a key does: the group it belongs to and the action in that group. */
export type IShellShortcut = {
  readonly group: 'history' | 'selection' | 'node' | 'mode'
  readonly action: string
}

/** Groups of `IShellKeys` that hold keys; a fixed list of four. */
const KEY_GROUPS = ['history', 'selection', 'node', 'mode'] as const

/** Shortcut by written key, indexed once per set of keys. */
const SHORTCUTS = new WeakMap<IShellKeys, ReadonlyMap<string, IShellShortcut>>()

/** Written key in the one order the index uses, without case: `alt+shift+mod+key`. */
function keyName(alt: boolean, shift: boolean, mod: boolean, key: string): string {
  return `${alt ? 'alt+' : ''}${shift ? 'shift+' : ''}${mod ? 'mod+' : ''}${key.toLowerCase()}`
}

/** Written key `text` in index order, whatever order its modifiers have. */
function normalKey(text: string): string {
  const names = text.split('+')
  /** Modifiers before the key. */
  const held = new Set(names.slice(0, -1))
  return keyName(held.has('alt'), held.has('shift'), held.has('mod'), names.at(-1) ?? '')
}

/** Shortcut of every written key in `keys`. */
function shortcutsOf(keys: IShellKeys): ReadonlyMap<string, IShellShortcut> {
  const known = SHORTCUTS.get(keys)
  if (known !== undefined) return known
  const index = new Map<string, IShellShortcut>()
  for (const group of KEY_GROUPS)
    for (const [action, written] of Object.entries(keys[group]))
      for (const text of written) index.set(normalKey(text), { group, action })
  SHORTCUTS.set(keys, index)
  return index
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

/**
 * Shortcut `keys` give a key event. Keys typed in text controls trigger none, and neither does a
 * key something else already used (it calls `preventDefault`), so an Escape that closes a select
 * list keeps the selection.
 */
export function shellShortcutOf(
  event: IShellKeyEvent,
  keys: IShellKeys | undefined
): IShellShortcut | undefined {
  if (keys === undefined || event.editable || event.defaultPrevented) return undefined
  return shortcutsOf(keys).get(
    keyName(event.altKey, event.shiftKey, event.metaKey || event.ctrlKey, event.key)
  )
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

  /** Runs the shortcut of a key pressed outside text controls. */
  readonly #onKeyDown = (event: KeyboardEvent): void => {
    const { keys } = this.#ref.current
    /** Shortcut the key event triggers. */
    const shortcut = shellShortcutOf(
      {
        key: event.key,
        metaKey: event.metaKey,
        ctrlKey: event.ctrlKey,
        shiftKey: event.shiftKey,
        altKey: event.altKey,
        defaultPrevented: event.defaultPrevented,
        editable: isEditableTarget(event.target)
      },
      keys
    )
    if (keys === undefined || shortcut === undefined) return
    const { group, action } = shortcut
    if ((group === 'node' || group === 'mode') && isInside(event.target, keys.ownKeysInside)) return
    // Command Z, D and G are browser shortcuts too, so they stay out of the browser.
    if (group === 'history' || group === 'node') event.preventDefault()
    this.#run(group, action)
  }

  /** Reports `action`; a node action only when the selected node allows it. */
  #run(group: IShellShortcut['group'], action: string): void {
    const handlers = this.#ref.current
    if (group === 'history') (action === 'redo' ? handlers.onRedo : handlers.onUndo)?.()
    else if (group === 'selection') handlers.onEscape?.('')
    else if (group === 'mode') handlers.onMode?.(action)
    else if (handlers.nodeActions?.includes(action) === true) handlers.onAction?.(action)
  }

  /** Removes the keydown listener from `window`. */
  readonly detach = (): void => {
    window.removeEventListener('keydown', this.#onKeyDown)
  }
}
