/**
 * Canvas selection and hover highlight overlay component (`canvas/highlight-overlay.tsx`): Renders
 * bordered selection box with `<id> · <part>` badge and subtle hover outline.
 */
import type { ReactElement } from 'react'
import type { ICanvasHighlightSnapshot } from './highlight.ts'

/** Props accepted by `StudioHighlightOverlay`. */
export type IStudioHighlightOverlayProps = {
  readonly snapshot: ICanvasHighlightSnapshot
}

/** Renders viewport-aligned selected and hovered highlight boxes over the preview canvas. */
export function StudioHighlightOverlay(props: IStudioHighlightOverlayProps): ReactElement {
  const { selected, hovered } = props.snapshot
  return (
    <div data-testid="canvas-highlight-layer" className="pointer-events-none absolute inset-0">
      {hovered !== undefined ? (
        <div
          data-testid="highlight-hover"
          data-highlight-kind="hovered"
          data-node-id={hovered.id}
          style={{
            left: hovered.rect.left,
            top: hovered.rect.top,
            width: hovered.rect.width,
            height: hovered.rect.height
          }}
          className="absolute border border-dashed border-sky-400/70 bg-sky-400/5"
        />
      ) : null}
      {selected !== undefined ? (
        <div
          data-testid="highlight-selected"
          data-highlight-kind="selected"
          data-node-id={selected.id}
          style={{
            left: selected.rect.left,
            top: selected.rect.top,
            width: selected.rect.width,
            height: selected.rect.height
          }}
          className="absolute border-2 border-primary bg-primary/5"
        >
          <span data-testid="highlight-selected-label">{selected.label}</span>
        </div>
      ) : null}
    </div>
  )
}
