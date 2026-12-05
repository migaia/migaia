/**
 * Open state shared by a collapsible root and the trigger and content parts inside it. The root
 * owns the state and hands it down through context, so opening and closing needs no layout
 * measurement: the content simply mounts while open and unmounts while closed.
 */
import { createContext, type Dispatch, type SetStateAction } from 'react'

/** What the trigger and content of one collapsible read from their root. */
export type ICollapsibleState = {
  readonly open: boolean
  readonly disabled: boolean
  /** Id of the content region; the trigger names it in `aria-controls`. */
  readonly contentId: string
  /** Asks the root to flip the open state. */
  readonly toggle: () => void
}

/** How the root applies an open-state change. */
export type ICollapsibleControl = {
  /** True when the page controls `open`; the root then only reports changes. */
  readonly isControlled: boolean
  readonly setInternalOpen: Dispatch<SetStateAction<boolean>>
  readonly onOpenChange?: (open: boolean) => void
}

/** Applies an open-state change: stores it when uncontrolled, then reports it. */
export function updateCollapsibleOpen(next: boolean, control: ICollapsibleControl): void {
  if (!control.isControlled) control.setInternalOpen(next)
  control.onOpenChange?.(next)
}

/** `data-state` value of an open or closed collapsible, the token shadcn styles select on. */
export function collapsibleDataState(open: boolean): 'open' | 'closed' {
  return open ? 'open' : 'closed'
}

/** State outside any collapsible: closed, disabled, and a toggle that does nothing. */
export const CollapsibleContext = createContext<ICollapsibleState>({
  open: false,
  disabled: true,
  contentId: '',
  toggle: () => undefined
})
