/**
 * Canvas drop-feedback overlay component (`canvas/drop-overlay.tsx`): Renders insertion line, slot
 * highlight, or forbidden drop indicator from a `IDropResolution`.
 */
import type { ReactElement } from 'react'
import type { IDropResolution } from './drop.ts'

/** Props accepted by `CanvasDropOverlay`. */
export type ICanvasDropOverlayProps = {
  readonly resolution: IDropResolution | undefined
}

/** Renders visual canvas drop indicators (insertion line, slot highlight, or forbidden badge). */
export function CanvasDropOverlay(props: ICanvasDropOverlayProps): ReactElement | null {
  /** Active drop resolution decision. */
  const res = props.resolution
  if (res === undefined) return null

  if (res.forbidden) {
    return (
      <div
        data-testid="drop-forbidden"
        data-drop-parent={res.parentId}
        role="status"
        className="pointer-events-none absolute inset-0 border-2 border-destructive bg-destructive/10"
      >
        <span>{res.reason}</span>
      </div>
    )
  }

  if (res.slotHighlight !== undefined) {
    return (
      <div
        data-testid="drop-slot-highlight"
        data-drop-slot={res.slotHighlight}
        className="pointer-events-none absolute inset-0 border-2 border-dashed border-primary bg-primary/10"
      >
        <span>slot:{res.slotHighlight}</span>
      </div>
    )
  }

  if (res.insertionLine !== undefined) {
    /** Line placement style positioned at the computed insertion boundary. */
    const lineStyle =
      res.insertionLine.orientation === 'vertical'
        ? { left: res.insertionLine.position, top: 0, bottom: 0, width: 2 }
        : { top: res.insertionLine.position, left: 0, right: 0, height: 2 }
    return (
      <div
        data-testid="drop-insertion-line"
        data-drop-index={res.index}
        data-orientation={res.insertionLine.orientation}
        style={lineStyle}
        className="pointer-events-none absolute bg-primary"
      />
    )
  }

  return (
    <div
      data-testid="drop-free-target"
      data-drop-x={res.freePosition?.x ?? 0}
      data-drop-y={res.freePosition?.y ?? 0}
      className="pointer-events-none absolute border border-primary"
    />
  )
}
