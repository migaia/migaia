/**
 * Full-viewport 3-column studio workbench shell (top toolbar + left sidebar + canvas + right rail).
 * Provides shadcn `<TooltipProvider>` directly (replacing the removed HOC unit) and emits global
 * keyboard shortcuts (undo, redo, Escape, node actions, canvas modes) with clean mount/unmount
 * lifecycle.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { TooltipProvider } from '@migaia/part-plugin-shadcn/ui/tooltip'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  StudioShortcutBinding,
  type IShortcutHandlers
} from '../../studio-helpers/shell-shortcuts.ts'

/** Props accepted by `StudioShell`. */
type IStudioShellProps = {
  readonly children?: ReactNode
} & IShortcutHandlers &
  IRootProps

export default definePart({
  escape: {
    reason:
      'provides the Radix tooltip context to the editor and binds the window keyboard shortcuts',
    kind: 'third-party'
  },
  examples: [
    {
      nodeActions: [],
      keys: {
        history: { undo: ['mod+z'], redo: ['mod+shift+z'] },
        selection: { clear: ['escape'] },
        node: { delete: ['backspace'] },
        mode: { select: ['v'], drag: ['h'] },
        ownKeysInside: '[role="dialog"]'
      }
    }
  ],
  library: 'studio',
  component: 'StudioShell',
  container: true,
  props: { nodeActions: 'array', keys: 'object' },
  events: ['undo', 'redo', 'escape', 'action', 'mode'],
  eventPayloads: {
    undo: 'studio-action',
    redo: 'studio-action',
    escape: 'studio-action',
    action: { type: 'string' },
    mode: { type: 'string' }
  }
})

/** Root 3-column layout shell with `<TooltipProvider>` and the window keyboard shortcuts. */
export function StudioShell(props: IStudioShellProps) {
  /** Latest shortcut callbacks kept in a ref so the window listener binds once per mount. */
  const handlersRef = useRef<IShortcutHandlers>(props)
  handlersRef.current = props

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
