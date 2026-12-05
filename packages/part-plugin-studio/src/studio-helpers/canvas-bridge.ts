/**
 * Effects that keep the studio canvas frame and its preview in step: the overlay controller's
 * synced props, the previewed interaction state, the optimistic layout style while a write runs,
 * and the open preview of an overlay node with the reasons it ends.
 */
import { useEffect, useRef, type RefObject } from 'react'
import { postPreviewStateToIframe } from './canvas-frame.ts'
import { buildOptimisticLayoutCss, syncOptimisticPreviewStyle } from './optimistic-preview.ts'
import { listenOverlayPreviewClosed, postOverlayPreview } from './overlay-preview.ts'
import type { ICanvasOverlayApi, ICanvasOverlayContext, IPage } from './types.ts'

/** Delay before the interaction state is posted again, for a frame still applying a write. */
const STATE_REPOST_MS = 180

/** Delay before the optimistic layout style is dropped once a write settles. */
const OPTIMISTIC_CLEAR_MS = 200

/** Canvas props the bridge reads. */
export type ICanvasBridgeProps = {
  readonly overlay?: ICanvasOverlayApi
  readonly previewState?: string
  readonly writePhase?: string
  /** Overlay node previewed open in the frame; empty when none is. */
  readonly overlayPreview?: string
  /** Asks to end the open overlay preview. */
  readonly onOverlayClosed?: () => void
} & ICanvasOverlayContext

/** Posts the interaction state now and once more after the frame settles; returns the cancel. */
function postPreviewState(
  iframeRef: RefObject<HTMLIFrameElement | null> | undefined,
  selected: string | undefined,
  previewState: string | undefined
): (() => void) | undefined {
  postPreviewStateToIframe(iframeRef?.current, selected, previewState)
  if (!previewState || !selected) return undefined
  /** Timer of the second post. */
  const timer = window.setTimeout(
    () => postPreviewStateToIframe(iframeRef?.current, selected, previewState),
    STATE_REPOST_MS
  )
  return () => window.clearTimeout(timer)
}

/** Applies the optimistic layout style while writing, and clears it after; returns the cancel. */
function syncOptimisticStyle(
  iframeRef: RefObject<HTMLIFrameElement | null> | undefined,
  page: IPage | undefined,
  writePhase: string | undefined
): (() => void) | undefined {
  /** Preview frame, once mounted. */
  const iframe = iframeRef?.current
  if (!iframe) return undefined
  if (writePhase === 'writing') {
    syncOptimisticPreviewStyle(iframe, buildOptimisticLayoutCss(page))
    return undefined
  }
  /** Timer of the clearing. */
  const timer = window.setTimeout(
    () => syncOptimisticPreviewStyle(iframeRef?.current, ''),
    OPTIMISTIC_CLEAR_MS
  )
  return () => window.clearTimeout(timer)
}

/** Closes the previously previewed overlay and opens `next` in the frame; records `next`. */
function moveOverlayPreview(
  iframe: HTMLIFrameElement | null | undefined,
  previous: { current: string },
  next: string
): void {
  if (previous.current !== '' && previous.current !== next) {
    postOverlayPreview(iframe, previous.current, false)
  }
  if (next !== '') postOverlayPreview(iframe, next, true)
  previous.current = next
}

/** Waits for the frame to report overlay `nodeId` closed; returns the stop. */
function watchOverlayClosed(
  iframe: HTMLIFrameElement | null | undefined,
  nodeId: string,
  onClosed: (() => void) | undefined
): (() => void) | undefined {
  if (nodeId === '' || onClosed === undefined) return undefined
  return listenOverlayPreviewClosed(iframe, nodeId, onClosed)
}

/** Asks to end the overlay preview once another node than the previewed one is selected. */
function endPreviewOnReselect(props: ICanvasBridgeProps): void {
  /** Previewed overlay node. */
  const open = props.overlayPreview ?? ''
  if (open !== '' && open !== props.selected) props.onOverlayClosed?.()
}

/** Tells a freshly loaded frame the controller, the interaction state and the open overlay. */
export function onPreviewFrameLoad(props: ICanvasBridgeProps): void {
  /** Preview frame. */
  const iframe = props.overlay?.iframeRef?.current
  props.overlay?.onIframeLoad()
  postPreviewStateToIframe(iframe, props.selected, props.previewState)
  if (props.overlayPreview) postOverlayPreview(iframe, props.overlayPreview, true)
}

/** Runs every canvas frame effect for `props`. */
export function useCanvasBridge(props: ICanvasBridgeProps): void {
  const { overlay, selected, page, previewState, writePhase } = props
  /** Overlay node the frame was last told to show open. */
  const shownOverlay = useRef('')
  /** Previewed overlay node; empty when none is. */
  const open = props.overlayPreview ?? ''

  useEffect(() => overlay?.sync(props), [overlay, props])
  useEffect(
    () => postPreviewState(overlay?.iframeRef, selected, previewState),
    [overlay, selected, previewState, writePhase, page]
  )
  useEffect(
    () => syncOptimisticStyle(overlay?.iframeRef, page, writePhase),
    [overlay, page, writePhase]
  )
  useEffect(
    () => moveOverlayPreview(overlay?.iframeRef?.current, shownOverlay, open),
    [overlay, open]
  )
  useEffect(() => endPreviewOnReselect(props), [selected, open])
  useEffect(
    () => watchOverlayClosed(overlay?.iframeRef?.current, open, props.onOverlayClosed),
    [overlay, open, props.onOverlayClosed]
  )
}
