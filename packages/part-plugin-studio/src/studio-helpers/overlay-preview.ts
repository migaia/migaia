/**
 * Canvas side of the overlay open-state preview: which parts are overlays, the message that opens
 * or closes one in the preview frame, and the listener for the preview reporting a close. The
 * receiver is the React runtime's preview-open registry (`@migaia/part-plugin-react/runtime`).
 */

/**
 * `postMessage` type that opens (`open: true`) or closes one overlay node in the preview frame.
 * Must equal the React runtime's `PREVIEW_OPEN_MESSAGE_TYPE`, which receives it.
 */
export const OVERLAY_PREVIEW_MESSAGE_TYPE = 'part-preview:set-open'

/**
 * `postMessage` type the preview frame sends when a previewed overlay closed itself (Escape,
 * outside click). Must equal the React runtime's `PREVIEW_OPEN_CLOSED_MESSAGE_TYPE`, which sends
 * it.
 */
export const OVERLAY_PREVIEW_CLOSED_MESSAGE_TYPE = 'part-preview:open-closed'

/** Message opening or closing overlay `nodeId` in the preview frame. */
export type IOverlayPreviewMessage = {
  readonly type: typeof OVERLAY_PREVIEW_MESSAGE_TYPE
  readonly nodeId: string
  readonly open: boolean
}

/** Part config fields that make a part an overlay. */
type IOverlayConfigView = {
  readonly slots?: readonly string[]
  readonly props?: Readonly<Record<string, unknown>>
}

/** True when the part config declares the `trigger` slot and an `open` prop. */
export function isOverlayPart(config: unknown): boolean {
  /** Config fields read here. */
  const view = config as IOverlayConfigView | undefined
  return (view?.slots ?? []).includes('trigger') && view?.props?.open !== undefined
}

/** Message opening (`open`) or closing overlay `nodeId` in the preview frame. */
export function overlayPreviewMessage(nodeId: string, open: boolean): IOverlayPreviewMessage {
  return { type: OVERLAY_PREVIEW_MESSAGE_TYPE, nodeId, open }
}

/** Posts the open state of overlay `nodeId` into the preview frame, when it is loaded. */
export function postOverlayPreview(
  iframe: HTMLIFrameElement | null | undefined,
  nodeId: string,
  open: boolean
): void {
  iframe?.contentWindow?.postMessage(overlayPreviewMessage(nodeId, open), '*')
}

/** `message` listener object waiting for one preview frame to report one overlay closed. */
class OverlayClosedListener {
  /** Preview frame whose window must send the report. */
  readonly #iframe: HTMLIFrameElement | null | undefined
  /** Overlay node the report must name. */
  readonly #nodeId: string
  /** Called with undefined (no open overlay) when the report arrives. */
  readonly #onClosed: (next: undefined) => void

  /** Creates the listener for overlay `nodeId` in the frame of `iframe`. */
  constructor(
    iframe: HTMLIFrameElement | null | undefined,
    nodeId: string,
    onClosed: (next: undefined) => void
  ) {
    this.#iframe = iframe
    this.#nodeId = nodeId
    this.#onClosed = onClosed
  }

  /** Calls `onClosed` when `event` is this frame reporting this overlay closed. */
  handleEvent(event: MessageEvent): void {
    /** Message fields read here. */
    const data = event.data as { readonly type?: unknown; readonly nodeId?: unknown } | null
    if (event.source !== this.#iframe?.contentWindow) return
    if (data?.type === OVERLAY_PREVIEW_CLOSED_MESSAGE_TYPE && data.nodeId === this.#nodeId)
      this.#onClosed(undefined)
  }
}

/**
 * Listens for the preview frame of `iframe` reporting overlay `nodeId` closed, then calls
 * `onClosed(undefined)`. Returns the function that stops listening.
 */
export function listenOverlayPreviewClosed(
  iframe: HTMLIFrameElement | null | undefined,
  nodeId: string,
  onClosed: (next: undefined) => void
): () => void {
  /** Listener registered on the editor window. */
  const listener = new OverlayClosedListener(iframe, nodeId, onClosed)
  window.addEventListener('message', listener)
  return () => window.removeEventListener('message', listener)
}
