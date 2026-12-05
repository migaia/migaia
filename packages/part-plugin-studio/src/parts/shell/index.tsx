/**
 * Full-viewport 3-column studio workbench shell (top toolbar + left sidebar + canvas + right rail).
 * Provides shadcn `<TooltipProvider>` directly (replacing the removed HOC unit) and emits global
 * Undo/Redo/Escape keyboard shortcuts with clean mount/unmount lifecycle.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Shortcut callback bag kept current via ref. */
type IShortcutHandlers = {
  readonly onUndo?: () => void
  readonly onRedo?: () => void
  readonly onEscape?: (id: string) => void
}

/** Props accepted by `StudioShell`. */
type IStudioShellProps = {
  readonly children?: ReactNode
} & IShortcutHandlers &
  IRootProps

/** True when a keyboard event originated inside a text input control. */
function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false
  return target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable
}

/** Key event fields the shell shortcuts depend on; `editable` is true inside a text control. */
export type IShellKeyEvent = {
  readonly key: string
  readonly metaKey: boolean
  readonly ctrlKey: boolean
  readonly shiftKey: boolean
  readonly defaultPrevented: boolean
  readonly editable: boolean
}

/**
 * Shortcut a key event triggers: undo, redo, or the Escape that clears the selection. Keys typed in
 * text controls trigger none, and neither does an Escape that a popup already used to close itself
 * (it calls `preventDefault`), so closing a select list keeps the selection.
 */
export function shellShortcutOf(event: IShellKeyEvent): 'undo' | 'redo' | 'escape' | undefined {
  if (event.editable) return undefined
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z')
    return event.shiftKey ? 'redo' : 'undo'
  if (event.key === 'Escape' && !event.defaultPrevented) return 'escape'
  return undefined
}

/** Window keyboard shortcut binding with symmetric attach/detach lifecycle. */
class StudioShortcutBinding {
  /** Ref holding the latest React event handler props. */
  readonly #ref: { readonly current: IShortcutHandlers }

  /** Attaches the keydown listener to `window`. */
  constructor(ref: { readonly current: IShortcutHandlers }) {
    this.#ref = ref
    window.addEventListener('keydown', this.#onKeyDown)
  }

  /** Dispatches Undo/Redo/Escape shortcuts outside editable inputs. */
  readonly #onKeyDown = (event: KeyboardEvent): void => {
    /** Shortcut the key event triggers. */
    const shortcut = shellShortcutOf({
      key: event.key,
      metaKey: event.metaKey,
      ctrlKey: event.ctrlKey,
      shiftKey: event.shiftKey,
      defaultPrevented: event.defaultPrevented,
      editable: isEditableTarget(event.target)
    })
    if (shortcut === 'undo' || shortcut === 'redo') event.preventDefault()
    if (shortcut === 'undo') this.#ref.current.onUndo?.()
    else if (shortcut === 'redo') this.#ref.current.onRedo?.()
    else if (shortcut === 'escape') this.#ref.current.onEscape?.('')
  }

  /** Removes the keydown listener from `window`. */
  readonly detach = (): void => {
    window.removeEventListener('keydown', this.#onKeyDown)
  }
}

export default definePart({
  escape: {
    reason:
      'provides the Radix tooltip context to the editor and binds the window undo, redo and Escape shortcuts',
    kind: 'third-party'
  },
  examples: [{}],
  library: 'studio',
  component: 'StudioShell',
  container: true,
  props: {},
  events: ['undo', 'redo', 'escape'],
  eventPayloads: { undo: 'studio-action', redo: 'studio-action', escape: 'studio-action' }
})

/** Root 3-column layout shell with `<TooltipProvider>` and window Undo/Redo/Escape shortcuts. */
export function StudioShell(props: IStudioShellProps) {
  /** Latest shortcut callbacks kept in a ref so the window listener binds once per mount. */
  const handlersRef = useRef<IShortcutHandlers>({
    onUndo: props.onUndo,
    onRedo: props.onRedo,
    onEscape: props.onEscape
  })
  handlersRef.current = { onUndo: props.onUndo, onRedo: props.onRedo, onEscape: props.onEscape }

  useEffect(() => new StudioShortcutBinding(handlersRef).detach, [])

  return (
    <TooltipProvider delayDuration={300} disableHoverableContent>
      <div
        {...(props.attrs as object)}
        style={props.style}
        className={
          props.className ??
          'grid h-screen w-full grid-cols-[264px_minmax(0,1fr)_320px] grid-rows-[48px_1fr] overflow-hidden bg-background text-foreground'
        }
      >
        {props.children}
      </div>
    </TooltipProvider>
  )
}
