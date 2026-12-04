/**
 * Scope a `shadcn:toast` shares with its composed close part, plus the timer and swipe helpers
 * behind the toast's auto-dismiss and swipe-to-dismiss behaviour.
 */
import { createContext } from 'react'

/** Minimum horizontal swipe distance in pixels that dismisses a toast. */
export const SWIPE_DISMISS_THRESHOLD_PX = 48

/** Dismiss reporter of the enclosing toast. */
export type IToastScope = { readonly dismiss: () => void }

/** Scope outside any toast: dismisses are dropped. */
export const ToastScope = createContext<IToastScope>({ dismiss: () => undefined })

/**
 * Starts the auto-dismiss timer of an open toast whose `duration` is above zero and returns its
 * cleanup. A closed toast or a zero duration starts nothing.
 */
export function scheduleToastDismiss(
  open: boolean,
  duration: number,
  dismiss: () => void
): (() => void) | undefined {
  if (!open || duration <= 0) return undefined
  /** Pending timeout, cleared when the toast closes or unmounts first. */
  const timer = setTimeout(dismiss, duration)
  return () => clearTimeout(timer)
}

/** True when a press at `startX` released at `endX` is a dismissing swipe. */
export function isToastSwipe(startX: number | null, endX: number): boolean {
  return startX !== null && Math.abs(endX - startX) >= SWIPE_DISMISS_THRESHOLD_PX
}
