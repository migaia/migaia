/**
 * Pointer layer over the preview frame while selecting or dragging a part: it forwards the mouse,
 * drag and wheel input to the overlay controller and opens the node context menu on right click.
 */
import { useState, type MouseEvent, type WheelEvent } from 'react'
import { getSiblingBounds } from '../helpers/structure-ops.ts'
import { NodeContextMenu } from './node-context-menu.tsx'
import type { ICanvasOverlayApi, IPage } from './types.ts'
import type { IStructureAction } from './types-ext.ts'

/** Node the open context menu acts on, and where it opened. */
type ICanvasMenuState = {
  readonly nodeId: string
  readonly x: number
  readonly y: number
}

/** Props accepted by `CanvasDropLayer`. */
type ICanvasDropLayerProps = {
  readonly overlay: ICanvasOverlayApi | undefined
  readonly page: IPage | undefined
  readonly selected: string | undefined
  readonly readOnly: boolean
  readonly multiSelectMode: boolean | undefined
  readonly locale: 'en' | 'zh'
  /** True while the layer takes pointer input (select mode or a dragged part). */
  readonly active: boolean
  readonly onSelect: ((detail: { id: string; scroll: boolean }) => void) | undefined
  readonly onStructureAction: ((action: IStructureAction) => void) | undefined
  readonly onRemoveNode: (() => void) | undefined
}

/** Scrolls the preview frame by the wheel delta the layer received. */
function scrollPreview(overlay: ICanvasOverlayApi | undefined, event: WheelEvent): void {
  overlay?.iframeRef?.current?.contentWindow?.scrollBy(event.deltaX, event.deltaY)
}

/**
 * Selects the node under a right click and returns the menu anchored there; undefined when no node
 * is under the pointer and none is selected.
 */
function openMenuAt(
  props: ICanvasDropLayerProps,
  event: MouseEvent<HTMLDivElement>
): ICanvasMenuState | undefined {
  event.preventDefault()
  event.stopPropagation()
  /** Node under the pointer, else the selection. */
  const nodeId = props.overlay?.hitTestAt?.(event.clientX, event.clientY) ?? props.selected
  if (!nodeId) return undefined
  props.onSelect?.({ id: nodeId, scroll: false })
  return { nodeId, x: event.clientX, y: event.clientY }
}

/** Renders the pointer layer (when active) and the node context menu. */
export function CanvasDropLayer(props: ICanvasDropLayerProps) {
  const { overlay, page } = props
  /** Open context menu, or null when closed. */
  const [menu, setMenu] = useState<ICanvasMenuState | null>(null)
  /** Sibling moves available to the menu's node. */
  const bounds =
    page && menu ? getSiblingBounds(page, menu.nodeId) : { canMoveUp: false, canMoveDown: false }
  return (
    <>
      {props.active ? (
        <div
          data-testid="drop-overlay"
          onMouseMove={overlay?.onOverlayMove}
          onMouseLeave={overlay?.onOverlayLeave}
          onMouseDown={overlay?.onOverlayDown}
          onMouseUp={overlay?.onOverlayUp}
          onContextMenu={(event) => setMenu(openMenuAt(props, event) ?? menu)}
          onWheel={(event) => scrollPreview(overlay, event)}
          onDragOver={overlay?.onDragOver}
          onDragLeave={overlay?.onDragLeave}
          onDrop={overlay?.onDrop}
          className="absolute inset-y-0 left-0 right-4 z-10 cursor-crosshair"
        />
      ) : null}
      <NodeContextMenu
        open={menu !== null}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        canMoveUp={bounds.canMoveUp}
        canMoveDown={bounds.canMoveDown}
        isRoot={menu?.nodeId === page?.root.id}
        readOnly={props.readOnly}
        multiSelectMode={props.multiSelectMode}
        locale={props.locale}
        onAction={props.onStructureAction}
        onDelete={props.onRemoveNode}
        onClose={() => setMenu(null)}
      />
    </>
  )
}
