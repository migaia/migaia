/**
 * Open state shared by the alert-dialog root and the parts inside it. Radix AlertDialog cannot be
 * closed by an outside click or by a plain button, so the root owns the open state and gives its
 * content and close parts a `dismiss` function through context.
 */
import { createContext, type Dispatch, type SetStateAction } from 'react'

/** How the root applies an open-state change. */
export type IAlertDialogControl = {
  /** True when the page controls `open`; the root then only reports changes. */
  readonly isControlled: boolean
  readonly setInternalOpen: Dispatch<SetStateAction<boolean>>
  readonly onOpenChange?: (open: boolean) => void
}

/** Applies an open-state change: stores it when uncontrolled, then reports it. */
export function updateAlertDialogOpen(next: boolean, control: IAlertDialogControl): void {
  if (!control.isControlled) control.setInternalOpen(next)
  control.onOpenChange?.(next)
}

/** Closes the nearest alert dialog; a no-op outside one. */
export const AlertDialogDismissContext = createContext<() => void>(() => undefined)
