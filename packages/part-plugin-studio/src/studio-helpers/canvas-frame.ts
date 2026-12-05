/**
 * Preview frame checks and messages of the studio canvas: whether the editor itself runs inside a
 * preview, whether a preview URL would embed the editor in itself, and the interaction-state
 * message the frame applies to one node.
 */

/** True when the current page URL has `?preview=1` (prevents nested self-hosting iframe loops). */
export function isNestedPreview(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('preview') === '1'
}

/** True when `src` resolves to the editor's own shell URL (prevents embedding studio inside itself). */
export function isSelfDocumentUrl(src: string | undefined): boolean {
  if (!src || src.trim() === '') return true
  if (typeof window === 'undefined') return false
  try {
    /** Preview URL resolved against the editor page. */
    const target = new URL(src, window.location.href)
    if (target.searchParams.get('preview') === '1') return false
    return target.origin === window.location.origin && target.pathname === window.location.pathname
  } catch {
    return true
  }
}

/** Posts the active dev-only interaction preview state into the preview iframe window. */
export function postPreviewStateToIframe(
  iframe: HTMLIFrameElement | null | undefined,
  nodeId: string | undefined,
  previewState: string | undefined
): void {
  /** Preview frame window, once loaded. */
  const win = iframe?.contentWindow
  if (!win) return
  if (!nodeId || !previewState) {
    win.postMessage({ type: 'part-preview:clear-states' }, '*')
    return
  }
  win.postMessage({ type: 'part-preview:set-state', nodeId, state: previewState }, '*')
}
