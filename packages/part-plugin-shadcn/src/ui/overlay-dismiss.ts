/**
 * Dismiss policy shared by the dialog and alert-dialog content parts: which of Escape and an
 * outside click may close the overlay, and the event guard that enforces it.
 */

/** Which dismiss gestures close an overlay; an omitted gesture keeps the part's default. */
export type IOverlayDismiss = {
  readonly escape?: boolean
  readonly outside?: boolean
}

/** Cancels a Radix dismiss event when the gesture is not allowed. */
export function guardDismiss(event: Event, allowed: boolean): void {
  if (!allowed) event.preventDefault()
}
