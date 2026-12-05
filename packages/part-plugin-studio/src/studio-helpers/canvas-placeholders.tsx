/**
 * Stand-ins the studio canvas shows instead of, or over, the preview frame: the notice of a nested
 * preview, the placeholder while no preview URL is ready, and the snap dot grid.
 */
import { GRID } from './tree.ts'

/** Shown when the editor itself runs inside a preview, where a nested frame would recurse. */
export function NestedPreviewNotice(props: { readonly title: string; readonly note: string }) {
  return (
    <div className="m-auto rounded-lg border border-dashed border-border bg-background px-6 py-8 text-center text-xs text-muted-foreground">
      <div className="font-semibold text-foreground">{props.title}</div>
      <div className="mt-1 font-mono text-[11px]">{props.note}</div>
    </div>
  )
}

/** Shown in place of the frame while the preview URL is missing or would embed the editor. */
export function PreviewPlaceholder(props: { readonly label: string }) {
  return (
    <div
      data-testid="preview-placeholder"
      className="flex h-full w-full items-center justify-center bg-background p-6 text-center text-xs text-muted-foreground"
    >
      <div className="rounded-lg border border-dashed border-border bg-card px-6 py-8">
        <div className="font-medium text-foreground">{props.label}</div>
      </div>
    </div>
  )
}

/** Dot grid at the snap step, drawn over the frame. */
export function CanvasDotGrid() {
  return (
    <div
      data-testid="editor-dot-grid"
      style={{
        backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
        backgroundSize: `${GRID}px ${GRID}px`
      }}
      className="pointer-events-none absolute inset-0 text-border/60 opacity-45"
    />
  )
}
