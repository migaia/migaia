/**
 * Thin studio preview canvas primitive (<130 lines): renders only the preview iframe, optional 8px
 * grid, highlight/drop/guide overlays, and `data-testid="drop-overlay"`. All hit-testing,
 * HighlightTracker measurement, snapping, and guides live in `hooks/canvas-overlay.ts`.
 */
import { useEffect } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsDotGrid, GraphicsPulse } from '@migaia/part-plugin-graphics'
import { GRID } from '../../studio-helpers/tree.ts'
import type { ICanvasOverlayApi, ICanvasOverlayContext } from '../../studio-helpers/types.ts'
import { OverlayBox } from './overlay-box.tsx'

/** Props accepted by `StudioCanvas`. */
export type IStudioCanvasProps = {
  readonly src?: string
  readonly targetUrl?: string
  readonly frameKey?: number
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly waitingLabel?: string
  readonly overlay?: ICanvasOverlayApi
} & ICanvasOverlayContext &
  IRootProps

/** True when the current page URL has `?preview=1` (prevents nested self-hosting iframe loops). */
function isNestedPreview(): boolean {
  if (typeof window === 'undefined') return false
  return new URLSearchParams(window.location.search).get('preview') === '1'
}

/** True when `src` resolves to the editor's own shell URL (prevents embedding studio inside itself). */
function isSelfDocumentUrl(src: string | undefined): boolean {
  if (!src || src.trim() === '') return true
  if (typeof window === 'undefined') return false
  try {
    const target = new URL(src, window.location.href)
    if (target.searchParams.get('preview') === '1') return false
    return target.origin === window.location.origin && target.pathname === window.location.pathname
  } catch {
    return true
  }
}

export default definePart({
  library: 'studio',
  component: 'StudioCanvas',
  props: {
    src: 'string',
    frameKey: 'number',
    selectMode: 'boolean',
    showGrid: 'boolean',
    waitingLabel: 'string',
    dragPart: 'string',
    selected: 'string',
    hovered: 'string',
    page: 'object',
    units: 'array',
    overlay: 'object'
  },
  events: ['select', 'hover', 'dropPart', 'moveFree', 'paint'],
  eventPayloads: {
    select: 'studio-action',
    hover: 'studio-action',
    dropPart: 'studio-action',
    moveFree: 'studio-action',
    paint: 'studio-action'
  }
})

/**
 * Thin preview canvas delegating all overlay measurement and interaction logic to
 * `hooks/canvas-overlay.ts`.
 */
export function StudioCanvas(props: IStudioCanvasProps) {
  const {
    overlay,
    selected,
    hovered,
    page,
    units,
    dragPart,
    onSelect,
    onHover,
    onDropPart,
    onMoveFree,
    onPaint
  } = props

  useEffect(() => {
    overlay?.sync({
      selected,
      hovered,
      page,
      units,
      dragPart,
      onSelect,
      onHover,
      onDropPart,
      onMoveFree,
      onPaint
    })
  }, [
    overlay,
    selected,
    hovered,
    page,
    units,
    dragPart,
    onSelect,
    onHover,
    onDropPart,
    onMoveFree,
    onPaint
  ])

  if (isNestedPreview()) {
    return (
      <main
        {...(props.attrs as object)}
        style={props.style}
        className="flex items-center justify-center bg-muted/40 p-6 text-center text-xs text-muted-foreground"
      >
        <div className="rounded-lg border border-dashed border-border bg-background px-6 py-8">
          <div className="font-semibold text-foreground">Studio Canvas (Self-Hosted Preview)</div>
          <div className="mt-1 font-mono text-[11px]">
            Nested preview iframe paused to prevent recursion
          </div>
        </div>
      </main>
    )
  }

  const highlights = overlay?.highlights ?? {}
  const dropHint = overlay?.dropHint
  const guides = overlay?.guides ?? []
  const resolvedSrc = props.src ?? props.targetUrl
  const showOverlay = Boolean(props.selectMode || dragPart)
  const previewBlocked = isSelfDocumentUrl(resolvedSrc)

  return (
    <main
      {...(props.attrs as object)}
      style={props.style}
      className="relative flex min-h-0 flex-1 overflow-hidden bg-muted/30"
    >
      {previewBlocked ? (
        <div
          data-testid="preview-placeholder"
          className="flex h-full w-full items-center justify-center bg-background p-6 text-center text-xs text-muted-foreground"
        >
          <div className="rounded-lg border border-dashed border-border bg-card px-6 py-8">
            <div className="font-medium text-foreground">{props.waitingLabel ?? ''}</div>
          </div>
        </div>
      ) : (
        <iframe
          key={`${resolvedSrc}-${props.frameKey ?? 0}`}
          ref={overlay?.iframeRef}
          src={resolvedSrc}
          title="Live preview"
          onLoad={overlay?.onIframeLoad}
          className="h-full w-full border-0 bg-background"
        />
      )}
      {props.showGrid ? (
        <div className="pointer-events-none absolute inset-0 opacity-35">
          <GraphicsDotGrid snapStep={GRID} width={1200} height={860} testId="editor-dot-grid" />
        </div>
      ) : null}
      {(props.frameKey ?? 0) > 0 ? (
        <div className="pointer-events-none absolute inset-0 z-15">
          <GraphicsPulse
            trigger={props.frameKey}
            width={1200}
            height={860}
            testId="editor-preview-pulse"
          />
        </div>
      ) : null}
      {highlights.hovered ? (
        <OverlayBox
          highlightKind="hover"
          box={highlights.hovered.box}
          label={`${highlights.hovered.id} · ${highlights.hovered.part}`}
          frameClass="z-20 border border-dashed border-primary/70 bg-primary/5"
          tagClass="bg-card text-foreground border border-border"
        />
      ) : null}
      {highlights.selected && highlights.selected.id !== page?.root.id ? (
        <OverlayBox
          highlightKind="select"
          box={highlights.selected.box}
          label={`${highlights.selected.id} · ${highlights.selected.part}`}
          frameClass="z-20 border-[1.5px] border-primary bg-primary/5"
          tagClass="bg-primary text-primary-foreground"
        />
      ) : null}
      {dropHint ? (
        <OverlayBox
          box={dropHint.box}
          label={dropHint.label}
          frameClass="z-30 border-2 border-dashed border-primary bg-primary/10"
          tagClass="bg-primary text-primary-foreground"
        />
      ) : null}
      {guides.map((g, idx) => (
        <div
          key={`g-${g.axis}-${idx}`}
          className={
            g.axis === 'x'
              ? 'pointer-events-none absolute top-0 bottom-0 z-30 w-px bg-primary/70'
              : 'pointer-events-none absolute right-0 left-0 z-30 h-px bg-primary/70'
          }
          style={g.axis === 'x' ? { left: g.at } : { top: g.at }}
        />
      ))}
      {showOverlay ? (
        <div
          data-testid="drop-overlay"
          onMouseMove={overlay?.onOverlayMove}
          onMouseLeave={overlay?.onOverlayLeave}
          onMouseDown={overlay?.onOverlayDown}
          onMouseUp={overlay?.onOverlayUp}
          onDragOver={overlay?.onDragOver}
          onDragLeave={overlay?.onDragLeave}
          onDrop={overlay?.onDrop}
          className="absolute inset-0 z-10 cursor-crosshair"
        />
      ) : null}
    </main>
  )
}
