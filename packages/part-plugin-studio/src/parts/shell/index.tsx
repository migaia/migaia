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
    if (isEditableTarget(event.target)) return
    const mod = event.metaKey || event.ctrlKey
    if (mod && event.key.toLowerCase() === 'z') {
      event.preventDefault()
      if (event.shiftKey) this.#ref.current.onRedo?.()
      else this.#ref.current.onUndo?.()
    } else if (event.key === 'Escape') {
      this.#ref.current.onEscape?.('')
    }
  }

  /** Removes the keydown listener from `window`. */
  readonly detach = (): void => {
    window.removeEventListener('keydown', this.#onKeyDown)
  }
}

export default definePart({
  examples: [{ title: 'shell' }],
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
