/**
 * Pointer layer over the preview frame while selecting or dragging a part: it forwards the mouse,
 * drag and wheel input to the overlay controller. A right click selects the node under the pointer
 * and leaves the event to the structure menu the editor composes around the canvas.
 */
import type { MouseEvent, WheelEvent } from 'react'
import type { ICanvasOverlayApi } from './types.ts'

/** Props accepted by `CanvasDropLayer`. */
type ICanvasDropLayerProps = {
  readonly overlay: ICanvasOverlayApi | undefined
  /** True while the layer takes pointer input (select mode or a dragged part). */
  readonly active: boolean
  readonly onSelect: ((detail: { id: string; scroll: boolean }) => void) | undefined
}

/** Scrolls the preview frame by the wheel delta the layer received. */
function scrollPreview(overlay: ICanvasOverlayApi | undefined, event: WheelEvent): void {
  overlay?.iframeRef?.current?.contentWindow?.scrollBy(event.deltaX, event.deltaY)
}

/**
 * Selects the node under a right click. The event is not cancelled, so the context menu around the
 * canvas opens on the selected node; with no node under the pointer the selection stays.
 */
function selectAt(props: ICanvasDropLayerProps, event: MouseEvent<HTMLDivElement>): void {
  /** Node under the pointer. */
  const nodeId = props.overlay?.hitTestAt?.(event.clientX, event.clientY)
  if (nodeId) props.onSelect?.({ id: nodeId, scroll: false })
}

/** Renders the pointer layer; it is hidden, and takes no input, while inactive. */
export function CanvasDropLayer(props: ICanvasDropLayerProps) {
  const { overlay } = props
  return (
    <div
      data-testid="drop-overlay"
      hidden={!props.active}
      onMouseMove={overlay?.onOverlayMove}
      onMouseLeave={overlay?.onOverlayLeave}
      onMouseDown={overlay?.onOverlayDown}
      onMouseUp={overlay?.onOverlayUp}
      onContextMenu={(event) => selectAt(props, event)}
      onWheel={(event) => scrollPreview(overlay, event)}
      onDragOver={overlay?.onDragOver}
      onDragLeave={overlay?.onDragLeave}
      onDrop={overlay?.onDrop}
      className="absolute inset-y-0 left-0 right-4 z-10 cursor-crosshair"
    />
  )
}
