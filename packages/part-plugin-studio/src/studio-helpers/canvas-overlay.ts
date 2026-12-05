/**
 * Canvas overlay hook (`defineHook`): binds `HighlightTracker`, pointer hit-testing, drop-target
 * resolution, and free-layout snapping to `StudioCanvas` via `CanvasOverlayController`.
 */
import { useEffect, useRef, useState, type DragEvent, type MouseEvent } from 'react'
import {
  findNodeElement,
  HighlightTracker,
  hitTestNode,
  measureHostRect,
  nearestContainer,
  snapWithGuides
} from '../runtime-entry.ts'
import { buildPartLookup, locate, lookupPart, snap, type IPartLookup } from './tree.ts'
import type {
  ICanvasOverlayApi,
  ICanvasOverlayContext,
  IDropHint,
  IGuide,
  IHighlightSnapshot,
  IOverlayBox
} from './types.ts'

/** Free-layout drag session snapshot. */
type IFreeDrag = {
  readonly id: string
  readonly startX: number
  readonly startY: number
  readonly origX: number
  readonly origY: number
  readonly box: IOverlayBox
  readonly siblings: readonly IOverlayBox[]
}

/** Combined overlay render snapshot pushed from controller to hook state. */
type IOverlayRenderState = {
  readonly highlights: IHighlightSnapshot
  readonly dropHint: IDropHint | undefined
  readonly guides: readonly IGuide[]
}

/** Stateful canvas overlay controller mediating iframe highlight tracking and pointer interactions. */
/**
 * Snapshot without the selection box when the selection is the page root `rootId`: the canvas marks
 * no root selection. Returns `snapshot` itself when it keeps everything.
 */
export function withoutRootSelection(
  snapshot: IHighlightSnapshot,
  rootId: string | undefined
): IHighlightSnapshot {
  if (rootId === undefined || snapshot.selected?.id !== rootId) return snapshot
  const { selected: _root, ...rest } = snapshot
  return rest
}

class CanvasOverlayController {
  /** State setter pushing overlay snapshots to React. */
  readonly #setState: (next: IOverlayRenderState) => void
  /** Attached iframe ref shared with `StudioCanvas`. */
  readonly iframeRef: { current: HTMLIFrameElement | null } = { current: null }
  /** Highlight measurement tracker for the active preview iframe. */
  readonly #tracker: HighlightTracker
  /** Latest synced canvas props/callbacks from `StudioCanvas`. */
  #ctx: ICanvasOverlayContext = {}
  /** Cached O(1) part lookup rebuilt when `units` changes. */
  #partLookup: IPartLookup = buildPartLookup(undefined)
  /** Active free-layout drag session, if any. */
  #drag: IFreeDrag | undefined
  /** Current measured highlight snapshot. */
  #highlights: IHighlightSnapshot = {}
  /** Current drop-target preview hint. */
  #dropHint: IDropHint | undefined
  /** Current alignment guides shown during free-layout dragging. */
  #guides: readonly IGuide[] = []

  /** Creates a controller publishing overlay state updates via `setState`. */
  constructor(setState: (next: IOverlayRenderState) => void) {
    this.#setState = setState
    this.#tracker = new HighlightTracker(this.#handleHighlights, this.#handleMutation)
  }

  /** Publishes the current overlay snapshot to React state. */
  #emitState(): void {
    this.#setState({ highlights: this.#highlights, dropHint: this.#dropHint, guides: this.#guides })
  }

  /** Receives updated highlight boxes from `HighlightTracker`. */
  readonly #handleHighlights = (snapshot: IHighlightSnapshot): void => {
    this.#highlights = withoutRootSelection(snapshot, this.#ctx.page?.root.id)
    this.#emitState()
  }

  /** Forwards iframe DOM mutations to the paint latency callback. */
  readonly #handleMutation = (): void => {
    this.#ctx.onPaint?.()
  }

  /** Resolves iframe document, local coordinates, and hit `[data-node]` element for a client point. */
  #resolveHit(clientX: number, clientY: number) {
    const iframe = this.iframeRef.current
    const doc = iframe?.contentDocument
    if (!iframe || !doc) return undefined
    const rect = iframe.getBoundingClientRect()
    const x = clientX - rect.left
    const y = clientY - rect.top
    const host = hitTestNode(doc, x, y)
    return { doc, x, y, host }
  }

  /**
   * Syncs latest canvas context (`selected`, `hovered`, `page`, `units`, callbacks) from
   * `StudioCanvas`.
   */
  readonly sync = (ctx: ICanvasOverlayContext): void => {
    if (ctx.units !== this.#ctx.units) this.#partLookup = buildPartLookup(ctx.units)
    this.#ctx = ctx
    this.#tracker.setTargets(ctx.selected, ctx.hovered)
  }

  /** Attaches the loaded preview iframe to `window.__canvas` and `HighlightTracker`. */
  readonly onIframeLoad = (): void => {
    const iframe = this.iframeRef.current
    if (!iframe) return
    ;(window as unknown as { __canvas?: Window | null }).__canvas = iframe.contentWindow
    this.#tracker.attach(iframe)
    this.#tracker.setTargets(this.#ctx.selected, this.#ctx.hovered)
  }

  /** Handles hover hit-testing or active free-layout drag movement over the overlay. */
  readonly onOverlayMove = (e: MouseEvent<HTMLDivElement>): void => {
    if (this.#drag) {
      const dx = e.clientX - this.#drag.startX
      const dy = e.clientY - this.#drag.startY
      const res = snapWithGuides(
        this.#drag.origX + dx,
        this.#drag.origY + dy,
        this.#drag.box.width,
        this.#drag.box.height,
        this.#drag.siblings,
        e.altKey
      )
      this.#guides = res.guides
      this.#emitState()
      this.#ctx.onMoveFree?.({ id: this.#drag.id, x: res.x, y: res.y })
      return
    }
    const hit = this.#resolveHit(e.clientX, e.clientY)
    this.#ctx.onHover?.(hit?.host?.getAttribute('data-node') ?? '')
  }

  /** Handles node selection and begins free-layout dragging when the parent uses `layout: 'free'`. */
  readonly onOverlayDown = (e: MouseEvent<HTMLDivElement>): void => {
    if (e.button !== 0) return
    const hit = this.#resolveHit(e.clientX, e.clientY)
    if (!hit) return
    const id = hit.host?.getAttribute('data-node') ?? undefined
    this.#ctx.onSelect?.({ id, scroll: false })
    if (!id || !this.#ctx.page || !hit.host) return
    const located = locate(this.#ctx.page.root, id)
    if (!located?.parent) return
    const parentUnit = lookupPart(this.#partLookup, located.parent.part)
    if (parentUnit?.config?.layout !== 'free') return
    const box = measureHostRect(hit.doc, hit.host)
    const siblings: IOverlayBox[] = []
    for (const sib of located.parent.children ?? []) {
      if (sib.id === id) continue
      const el = findNodeElement(hit.doc, sib.id)
      if (!el) continue
      const r = measureHostRect(hit.doc, el)
      siblings.push({ left: r.left, top: r.top, width: r.width, height: r.height })
    }
    this.#drag = {
      id,
      startX: e.clientX,
      startY: e.clientY,
      origX: Number(located.node.style?.x ?? 0),
      origY: Number(located.node.style?.y ?? 0),
      box: { left: box.left, top: box.top, width: box.width, height: box.height },
      siblings
    }
  }

  /** Finishes any active free-layout drag and clears alignment guides. */
  readonly onOverlayUp = (): void => {
    if (!this.#drag) return
    this.#drag = undefined
    this.#guides = []
    this.#emitState()
  }

  /** Clears hover highlight when the pointer leaves the overlay outside of a drag. */
  readonly onOverlayLeave = (): void => {
    if (!this.#drag) this.#ctx.onHover?.('')
  }

  /** Computes the nearest container drop-target highlight box during palette drag-over. */
  readonly onDragOver = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    if (!this.#ctx.page) return
    const hit = this.#resolveHit(e.clientX, e.clientY)
    if (!hit) return
    const hitId = hit.host?.getAttribute('data-node') ?? undefined
    const target = nearestContainer(this.#ctx.page, this.#partLookup, hitId)
    const el = findNodeElement(hit.doc, target.id)
    if (!el) {
      this.#dropHint = undefined
      this.#emitState()
      return
    }
    const r = measureHostRect(hit.doc, el)
    this.#dropHint = {
      box: { left: r.left, top: r.top, width: r.width, height: r.height },
      label: `Drop into ${target.id}`
    }
    this.#emitState()
  }

  /** Clears the drop-target preview box when drag leaves the overlay. */
  readonly onDragLeave = (): void => {
    this.#dropHint = undefined
    this.#emitState()
  }

  /**
   * Inserts the dragged palette part into the resolved container (with snapped coords for free
   * layouts).
   */
  readonly onDrop = (e: DragEvent<HTMLDivElement>): void => {
    e.preventDefault()
    this.#dropHint = undefined
    this.#emitState()
    const partId = e.dataTransfer.getData('text/part') || this.#ctx.dragPart
    if (!partId || !this.#ctx.page) return
    const hit = this.#resolveHit(e.clientX, e.clientY)
    if (!hit) return
    const hitId = hit.host?.getAttribute('data-node') ?? undefined
    const target = nearestContainer(this.#ctx.page, this.#partLookup, hitId)
    const targetUnit = lookupPart(this.#partLookup, target.part)
    let at: { x: number; y: number } | undefined
    if (targetUnit?.config?.layout === 'free') {
      const el = findNodeElement(hit.doc, target.id)
      const base = el ? measureHostRect(hit.doc, el) : new DOMRect(0, 0, 0, 0)
      at = { x: snap(hit.x - base.left, e.altKey), y: snap(hit.y - base.top, e.altKey) }
    }
    this.#ctx.onDropPart?.({ partId, parentId: target.id, at })
  }

  /** Returns the `[data-node]` id at viewport coordinates `(clientX, clientY)`, if any. */
  readonly hitTestAt = (clientX: number, clientY: number): string | undefined => {
    return this.#resolveHit(clientX, clientY)?.host?.getAttribute('data-node') ?? undefined
  }

  /** Detaches all DOM observers when the canvas unmounts. */
  detach(): void {
    this.#tracker.detach()
  }
}

/** React hook creating and cleaning up one `CanvasOverlayController` per canvas node. */
export function useCanvasOverlay(): ICanvasOverlayApi {
  /** Reactive overlay state (`highlights`, `dropHint`, `guides`). */
  const [state, setState] = useState<IOverlayRenderState>({
    highlights: {},
    dropHint: undefined,
    guides: []
  })
  /** Controller instance retained across renders. */
  const controllerRef = useRef<CanvasOverlayController | null>(null)
  if (controllerRef.current === null) {
    controllerRef.current = new CanvasOverlayController(setState)
  }
  const controller = controllerRef.current

  useEffect(() => detachOnCleanup(controller), [controller])

  return {
    iframeRef: controller.iframeRef,
    highlights: state.highlights,
    dropHint: state.dropHint,
    guides: state.guides,
    sync: controller.sync,
    onIframeLoad: controller.onIframeLoad,
    onOverlayMove: controller.onOverlayMove,
    onOverlayDown: controller.onOverlayDown,
    onOverlayUp: controller.onOverlayUp,
    onOverlayLeave: controller.onOverlayLeave,
    onDragOver: controller.onDragOver,
    onDragLeave: controller.onDragLeave,
    onDrop: controller.onDrop,
    hitTestAt: controller.hitTestAt
  }
}

/** Returns an effect cleanup that detaches `controller`. */
function detachOnCleanup(controller: CanvasOverlayController): () => void {
  return () => controller.detach()
}
