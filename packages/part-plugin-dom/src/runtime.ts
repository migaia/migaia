/**
 * Framework-free browser-native runtime helpers imported by generated code for `dom:*` effects
 * (`copyToClipboard`, `scrollToTarget`, `setDocumentTitle`, `focusNode`, `openWindow`,
 * `runMotionEffect`).
 */

/** Copies `text` to the browser clipboard when `navigator.clipboard` is available. */
export async function copyToClipboard(text: string): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.clipboard) return false
  await navigator.clipboard.writeText(String(text))
  return true
}

/** Scrolls the target element matched by CSS selector or element reference into view. */
export function scrollToTarget(
  target: string | Element,
  options: ScrollIntoViewOptions = { behavior: 'smooth', block: 'nearest' }
): void {
  if (typeof document === 'undefined') return
  /** Resolved DOM element to scroll into view. */
  const el = typeof target === 'string' ? document.querySelector(target) : target
  el?.scrollIntoView(options)
}

/** Sets `document.title` when running in a browser document. */
export function setDocumentTitle(title: string): void {
  if (typeof document === 'undefined') return
  document.title = String(title)
}

/** Moves focus to the target element matched by selector or element reference. */
export function focusNode(target: string | HTMLElement): void {
  if (typeof document === 'undefined') return
  /** Resolved focusable element. */
  const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
  el?.focus()
}

/** Opens a URL in a new browser tab/window with safe `noopener,noreferrer` defaults. */
export function openWindow(
  url: string,
  target = '_blank',
  features = 'noopener,noreferrer'
): Window | null {
  if (typeof window === 'undefined') return null
  return window.open(url, target, features)
}

/** Runs a Web Animations API effect on `target` when supported by the browser. */
export function runMotionEffect(
  target: string | Element,
  keyframes: Keyframe[] | PropertyIndexedKeyframes,
  options?: KeyframeAnimationOptions
): Animation | undefined {
  if (typeof document === 'undefined') return undefined
  /** Resolved target element. */
  const el = typeof target === 'string' ? document.querySelector(target) : target
  if (!el || typeof el.animate !== 'function') return undefined
  return el.animate(keyframes, options)
}
