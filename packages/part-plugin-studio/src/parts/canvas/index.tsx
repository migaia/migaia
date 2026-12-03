/**
 * Studio preview canvas (`studio:canvas`): renders a centered device frame (`1280` / `768` /
 * `390`), pixel rulers, selection path breadcrumbs, on-canvas selection toolbar, right-click node
 * context menu, preview interaction-state `postMessage` bridge, dot-grid, and `drop-overlay`.
 */
import { useEffect, useState, type MouseEvent } from 'react'
import { Button } from '@migaia/part-plugin-shadcn/ui/button'
import { definePart, normalizeUiLocale, type IRootProps } from '@migaia/part-host'
import { getSiblingBounds } from '../../helpers/structure-ops.ts'
import { humanPartName } from '../../studio-helpers/human-labels.ts'
import { studioMessages } from '../../studio-helpers/messages.ts'
import { NodeContextMenu } from '../../studio-helpers/node-context-menu.tsx'
import {
  buildOptimisticLayoutCss,
  syncOptimisticPreviewStyle
} from '../../studio-helpers/optimistic-preview.ts'
import {
  isOverlayPart,
  listenOverlayPreviewClosed,
  postOverlayPreview
} from '../../studio-helpers/overlay-preview.ts'
import {
  buildPartLookup,
  GRID,
  locate,
  lookupPart,
  slotNodesOf
} from '../../studio-helpers/tree.ts'
import type { ICanvasOverlayApi, ICanvasOverlayContext, INode } from '../../studio-helpers/types.ts'
import type { IStructureAction } from '../../studio-helpers/types-ext.ts'
import { OverlayBox } from './overlay-box.tsx'
import { CanvasSelectionToolbar } from './selection-toolbar.tsx'

/** Device viewport pixel widths keyed by device preset. */
const DEVICE_WIDTH_PX: Readonly<Record<string, number>> = {
  desktop: 1280,
  tablet: 768,
  mobile: 390
}

/** Fixed horizontal ruler ticks (compile-time constant list). */
const RULER_TICKS = [0, 160, 320, 480, 640, 800, 960, 1120] as const

/** Active canvas context menu anchor state. */
type ICanvasMenuState = {
  readonly nodeId: string
  readonly x: number
  readonly y: number
}

/** Props accepted by `StudioCanvas`. */
export type IStudioCanvasProps = {
  readonly src?: string
  readonly targetUrl?: string
  readonly frameKey?: number
  readonly selectMode?: boolean
  readonly showGrid?: boolean
  readonly deviceWidth?: 'desktop' | 'tablet' | 'mobile'
  readonly locale?: 'en' | 'zh'
  readonly readOnly?: boolean
  readonly multiSelectMode?: boolean
  readonly previewState?: string
  readonly writePhase?: string
  readonly waitingLabel?: string
  readonly overlay?: ICanvasOverlayApi
  readonly onStructureAction?: (action: IStructureAction) => void
  readonly onRemoveNode?: () => void
} & ICanvasOverlayContext &
  IRootProps

/**
 * Iteratively computes the breadcrumb path from `root` to `targetId` in O(N), through children and
 * the nodes held in named slots.
 */
function computeSelectionPath(root: INode | undefined, targetId: string | undefined): INode[] {
  if (!root || !targetId) return []
  const stack: { readonly node: INode; readonly path: INode[] }[] = [{ node: root, path: [root] }]
  while (stack.length > 0) {
    const current = stack.pop()!
    if (current.node.id === targetId) return current.path
    /** Slot nodes, then children: the order the outline lists them. */
    const children = [...slotNodesOf(current.node), ...(current.node.children ?? [])]
    for (let i = children.length - 1; i >= 0; i -= 1) {
      const child = children[i]
      if (child) stack.push({ node: child, path: [...current.path, child] })
    }
  }
  return []
}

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

/** Posts the active dev-only interaction preview state into the preview iframe window. */
function postPreviewStateToIframe(
  iframe: HTMLIFrameElement | null | undefined,
  nodeId: string | undefined,
  previewState: string | undefined
): void {
  const win = iframe?.contentWindow
  if (!win) return
  if (!nodeId || !previewState) {
    win.postMessage({ type: 'part-preview:clear-states' }, '*')
    return
  }
  win.postMessage({ type: 'part-preview:set-state', nodeId, state: previewState }, '*')
}

/**
 * Toggles the open preview of overlay `nodeId`: closes it when it is the open one, else opens it.
 * Writes nothing to the page; only the preview frame and the canvas state change.
 */
function toggleOverlayPreview(
  iframe: HTMLIFrameElement | null | undefined,
  nodeId: string,
  openOverlay: string | undefined,
  setOpenOverlay: (next: string | undefined) => void
): void {
  /** True when this toggle opens the overlay. */
  const open = openOverlay !== nodeId
  postOverlayPreview(iframe, nodeId, open)
  setOpenOverlay(open ? nodeId : undefined)
}

export default definePart({
  examples: [{ src: 'canvas' }],
  library: 'studio',
  component: 'StudioCanvas',
  props: {
    src: 'string',
    frameKey: 'number',
    selectMode: 'boolean',
    showGrid: 'boolean',
    deviceWidth: 'string',
    locale: 'string',
    readOnly: 'boolean',
    multiSelectMode: 'boolean',
    previewState: 'string',
    writePhase: 'string',
    waitingLabel: 'string',
    dragPart: 'string',
    selected: 'string',
    hovered: 'string',
    page: 'object',
    units: 'array',
    overlay: 'object'
  },
  events: ['select', 'hover', 'dropPart', 'moveFree', 'paint', 'structureAction', 'removeNode'],
  eventPayloads: {
    select: 'studio-action',
    hover: 'studio-action',
    dropPart: 'studio-action',
    moveFree: 'studio-action',
    paint: 'studio-action',
    structureAction: 'studio-action',
    removeNode: 'studio-action'
  }
})

/** Preview canvas with device frame, rulers, selection breadcrumbs, context menu, and toolbar. */
export function StudioCanvas(props: IStudioCanvasProps) {
  const {
    overlay,
    selected,
    hovered,
    page,
    units,
    dragPart,
    previewState,
    onSelect,
    onHover,
    onDropPart,
    onMoveFree,
    onPaint
  } = props
  /** Open right-click node context menu state, or null when closed. */
  const [menu, setMenu] = useState<ICanvasMenuState | null>(null)
  /** Overlay node previewed open in the frame, or undefined. */
  const [openOverlay, setOpenOverlay] = useState<string | undefined>(undefined)

  // Selecting another node ends the open preview of the previous overlay.
  useEffect(() => {
    if (openOverlay === undefined || openOverlay === selected) return
    postOverlayPreview(overlay?.iframeRef?.current, openOverlay, false)
    setOpenOverlay(undefined)
  }, [overlay, selected, openOverlay])

  // The preview reports the overlay closed itself (Escape, outside click).
  useEffect(
    () =>
      openOverlay === undefined
        ? undefined
        : listenOverlayPreviewClosed(overlay?.iframeRef?.current, openOverlay, setOpenOverlay),
    [overlay, openOverlay]
  )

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

  useEffect(() => {
    postPreviewStateToIframe(overlay?.iframeRef?.current, selected, previewState)
    if (!previewState || !selected) return undefined
    const timer = window.setTimeout(() => {
      postPreviewStateToIframe(overlay?.iframeRef?.current, selected, previewState)
    }, 180)
    return () => window.clearTimeout(timer)
  }, [overlay, selected, previewState, props.writePhase, page])

  useEffect(() => {
    const iframe = overlay?.iframeRef?.current
    if (!iframe) return undefined
    if (props.writePhase === 'writing') {
      syncOptimisticPreviewStyle(iframe, buildOptimisticLayoutCss(page))
      return undefined
    }
    const timer = window.setTimeout(() => {
      syncOptimisticPreviewStyle(overlay?.iframeRef?.current, '')
    }, 200)
    return () => window.clearTimeout(timer)
  }, [overlay, page, props.writePhase])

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

  const locale = normalizeUiLocale(props.locale)
  const msg = studioMessages[locale]
  const highlights = overlay?.highlights ?? {}
  const dropHint = overlay?.dropHint
  const guides = overlay?.guides ?? []
  const partLookup = buildPartLookup(props.units ?? [])
  const resolvedSrc = props.src ?? props.targetUrl
  const showOverlay = Boolean(props.selectMode || dragPart)
  const previewBlocked = isSelfDocumentUrl(resolvedSrc)
  const deviceKey = props.deviceWidth ?? 'desktop'
  const framePx = DEVICE_WIDTH_PX[deviceKey] ?? 1280
  const breadcrumbs = computeSelectionPath(page?.root, selected)
  const readOnly = Boolean(props.readOnly)
  const canMutateSelected = Boolean(!readOnly && selected && page?.root.id !== selected)
  const hasSelectedToolbar = Boolean(selected && page?.root.id !== selected)
  const selectedBounds =
    page && selected ? getSiblingBounds(page, selected) : { canMoveUp: false, canMoveDown: false }
  /** Part of the selected node, for the overlay-preview toggle. */
  const selectedPart =
    page && selected
      ? lookupPart(partLookup, locate(page.root, selected)?.node.part ?? '')
      : undefined
  const menuBounds =
    page && menu ? getSiblingBounds(page, menu.nodeId) : { canMoveUp: false, canMoveDown: false }

  return (
    <main
      {...(props.attrs as object)}
      style={props.style}
      className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-muted/35"
    >
      {/* Top pixel ruler strip */}
      <div
        data-testid="canvas-rulers"
        aria-hidden="true"
        className="flex h-5 shrink-0 items-center justify-between overflow-hidden border-b border-border/70 bg-sidebar/70 px-6 font-mono text-[9px] text-muted-foreground/75 select-none"
      >
        {RULER_TICKS.map((tick) => (
          <span key={tick} className="shrink-0">
            {tick}
          </span>
        ))}
      </div>

      {readOnly ? (
        <div
          role="status"
          data-testid="editor-readonly-banner"
          className="flex shrink-0 items-center justify-center gap-2 border-b border-amber-500/30 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-300"
        >
          <span>{msg.readOnlyHint}</span>
        </div>
      ) : null}

      {/* Centered device frame stage */}
      <div className="relative flex min-h-0 flex-1 items-stretch justify-center overflow-auto p-3">
        <div
          data-testid="canvas-device-frame"
          data-device-width={deviceKey}
          style={{
            width: deviceKey === 'desktop' ? '100%' : `${framePx}px`,
            maxWidth: deviceKey === 'desktop' ? '100%' : `${framePx}px`
          }}
          className="relative flex min-h-0 shrink-0 flex-col overflow-hidden rounded-lg border border-border bg-background shadow-sm"
        >
          <div className="flex h-7 shrink-0 items-center gap-1.5 border-b border-border bg-muted/50 px-3 text-[11px] text-muted-foreground">
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
            <span className="size-2 rounded-full bg-border" />
            <span className="ml-2 truncate font-mono">
              {(page as { readonly route?: string } | undefined)?.route ??
                (page?.id ? `/${page.id}` : '/')}{' '}
              · {framePx}px
            </span>
            {hasSelectedToolbar ? (
              <CanvasSelectionToolbar
                msg={msg}
                readOnly={readOnly}
                canMoveUp={selectedBounds.canMoveUp}
                canMoveDown={selectedBounds.canMoveDown}
                canMutate={canMutateSelected}
                onStructureAction={props.onStructureAction}
                onRemoveNode={props.onRemoveNode}
                overlayPreview={
                  selected !== undefined && isOverlayPart(selectedPart?.config)
                    ? {
                        pressed: openOverlay === selected,
                        onToggle: () =>
                          toggleOverlayPreview(
                            overlay?.iframeRef?.current,
                            selected,
                            openOverlay,
                            setOpenOverlay
                          )
                      }
                    : undefined
                }
              />
            ) : null}
          </div>

          <div className="relative flex min-h-0 flex-1 overflow-hidden">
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
                data-testid="live-preview-iframe"
                title={msg.livePreviewTitle}
                onLoad={() => {
                  overlay?.onIframeLoad()
                  postPreviewStateToIframe(overlay?.iframeRef?.current, selected, previewState)
                  // A reloaded frame lost the open preview; open the overlay again.
                  if (openOverlay !== undefined)
                    postOverlayPreview(overlay?.iframeRef?.current, openOverlay, true)
                }}
                className="h-full w-full border-0 bg-background"
              />
            )}
            {props.showGrid ? (
              <div
                data-testid="editor-dot-grid"
                style={{
                  backgroundImage: 'radial-gradient(circle, currentColor 1px, transparent 1px)',
                  backgroundSize: `${GRID}px ${GRID}px`
                }}
                className="pointer-events-none absolute inset-0 text-border/60 opacity-45"
              />
            ) : null}
            {highlights.hovered ? (
              <OverlayBox
                highlightKind="hover"
                box={highlights.hovered.box}
                label={`${humanPartName(
                  highlights.hovered.part,
                  undefined,
                  locale,
                  lookupPart(partLookup, highlights.hovered.part)?.config as Parameters<
                    typeof humanPartName
                  >[3]
                )} · ${highlights.hovered.id}`}
                frameClass="z-20 border border-dashed border-primary/70 bg-primary/5"
                tagClass="bg-card text-foreground border border-border"
              />
            ) : null}
            {highlights.selected && highlights.selected.id !== page?.root.id ? (
              <>
                <OverlayBox
                  highlightKind="select"
                  box={highlights.selected.box}
                  label={`${humanPartName(
                    highlights.selected.part,
                    undefined,
                    locale,
                    lookupPart(partLookup, highlights.selected.part)?.config as Parameters<
                      typeof humanPartName
                    >[3]
                  )} · ${highlights.selected.id}`}
                  frameClass="z-20 border-[1.5px] border-primary bg-primary/5"
                  tagClass="bg-primary text-primary-foreground"
                />
                <div
                  data-testid="canvas-insert-handle"
                  style={{
                    left: highlights.selected.box.left + highlights.selected.box.width / 2 - 10,
                    top: highlights.selected.box.top + highlights.selected.box.height - 10
                  }}
                  className="pointer-events-none absolute z-30 flex size-5 items-center justify-center rounded-full border border-primary bg-background font-mono text-[11px] font-bold text-primary shadow-sm"
                >
                  +
                </div>
              </>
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
                onContextMenu={(e: MouseEvent<HTMLDivElement>) => {
                  e.preventDefault()
                  e.stopPropagation()
                  const targetId = overlay?.hitTestAt?.(e.clientX, e.clientY) ?? selected
                  if (!targetId) return
                  onSelect?.({ id: targetId, scroll: false })
                  setMenu({ nodeId: targetId, x: e.clientX, y: e.clientY })
                }}
                onWheel={(e) => {
                  const win = overlay?.iframeRef?.current?.contentWindow
                  if (win) win.scrollBy(e.deltaX, e.deltaY)
                }}
                onDragOver={overlay?.onDragOver}
                onDragLeave={overlay?.onDragLeave}
                onDrop={overlay?.onDrop}
                className="absolute inset-y-0 left-0 right-4 z-10 cursor-crosshair"
              />
            ) : null}
          </div>
        </div>
      </div>

      {/* Selection path breadcrumbs bar */}
      <div
        data-testid="canvas-breadcrumbs"
        className="flex h-7 shrink-0 items-center gap-1 overflow-x-auto border-t border-border bg-sidebar/80 px-3 font-mono text-[11px] text-muted-foreground"
      >
        {breadcrumbs.length === 0 ? (
          <span>{page?.id ?? 'canvas'}</span>
        ) : (
          breadcrumbs.map((node, idx) => (
            <span key={node.id} className="inline-flex shrink-0 items-center gap-1">
              {idx > 0 ? <span aria-hidden="true">›</span> : null}
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className={`h-5 px-1.5 font-mono text-[11px] ${
                  node.id === selected ? 'bg-accent font-semibold text-foreground' : ''
                }`}
                onClick={() => onSelect?.({ id: node.id, scroll: true })}
              >
                {node.id}
              </Button>
            </span>
          ))
        )}
      </div>

      <NodeContextMenu
        open={menu !== null}
        x={menu?.x ?? 0}
        y={menu?.y ?? 0}
        canMoveUp={menuBounds.canMoveUp}
        canMoveDown={menuBounds.canMoveDown}
        isRoot={menu?.nodeId === page?.root.id}
        readOnly={readOnly}
        multiSelectMode={props.multiSelectMode}
        locale={locale}
        onAction={props.onStructureAction}
        onDelete={props.onRemoveNode}
        onClose={() => setMenu(null)}
      />
    </main>
  )
}
