/**
 * Canvas selection & hover highlight model (`canvas/highlight.ts`): Computes viewport-relative
 * highlight boxes that track outline selection (with scroll-into-view calculation), pointer hover,
 * canvas scroll offsets, and post-HMR layout box updates.
 */
import type { ICanvasRect } from './grid.ts'

/** Layout metadata registered for one rendered node on the preview canvas. */
export type INodeLayoutEntry = {
  readonly id: string
  readonly part: string
  /** Document-space bounding box prior to viewport scroll offset subtraction. */
  readonly rect: ICanvasRect
}

/** Computed highlight frame rendered over the canvas viewport. */
export type ICanvasHighlightBox = {
  readonly id: string
  readonly part: string
  readonly label: string
  readonly rect: ICanvasRect
}

/** Snapshot returned by `CanvasHighlightModel.getSnapshot()`. */
export type ICanvasHighlightSnapshot = {
  readonly selected?: ICanvasHighlightBox
  readonly hovered?: ICanvasHighlightBox
  readonly scrollIntoViewTarget?: { readonly left: number; readonly top: number }
}

/** Translates a document-space rect into viewport-relative coordinates for `(scrollX, scrollY)`. */
function toViewportRect(rect: ICanvasRect, scrollX: number, scrollY: number): ICanvasRect {
  return {
    left: rect.left - scrollX,
    top: rect.top - scrollY,
    width: rect.width,
    height: rect.height
  }
}

/** Stateful highlight tracker synchronized with outline selection, scroll, and HMR updates. */
export class CanvasHighlightModel {
  /** Latest measured document-space boxes keyed by node id for O(1) lookup. */
  readonly #layouts = new Map<string, INodeLayoutEntry>()
  /** Currently selected node id. */
  #selectedId: string | undefined
  /** Currently hovered node id. */
  #hoveredId: string | undefined
  /** Current horizontal scroll offset of the canvas viewport. */
  #scrollX = 0
  /** Current vertical scroll offset of the canvas viewport. */
  #scrollY = 0
  /** Current viewport size used to compute scroll-into-view offsets. */
  #viewport: { readonly width: number; readonly height: number } = { width: 1280, height: 720 }
  /** Pending scroll target requested by the most recent outline selection, if out of view. */
  #scrollTarget: { readonly left: number; readonly top: number } | undefined

  /** Replaces the measured node layout map (e.g. initial paint or post-HMR layout update). */
  setLayouts(entries: readonly INodeLayoutEntry[]): void {
    this.#layouts.clear()
    for (const entry of entries) {
      this.#layouts.set(entry.id, entry)
    }
  }

  /** Updates the canvas viewport dimensions. */
  setViewport(width: number, height: number): void {
    this.#viewport = { width, height }
  }

  /**
   * Selects `nodeId` (for example from the outline panel), computing a scroll-into-view target when
   * the node currently lies outside the visible viewport.
   */
  select(nodeId: string | undefined, scrollIntoView = true): ICanvasHighlightSnapshot {
    this.#selectedId = nodeId
    this.#scrollTarget = undefined
    if (scrollIntoView && nodeId !== undefined) {
      /** Document-space layout entry for the newly selected node. */
      const entry = this.#layouts.get(nodeId)
      if (entry !== undefined) {
        /** Viewport-relative box before scrolling. */
        const viewRect = toViewportRect(entry.rect, this.#scrollX, this.#scrollY)
        /** Whether any edge of `viewRect` lies outside the viewport. */
        const outOfView =
          viewRect.top < 0 ||
          viewRect.top + viewRect.height > this.#viewport.height ||
          viewRect.left < 0 ||
          viewRect.left + viewRect.width > this.#viewport.width
        if (outOfView) {
          this.#scrollX = Math.max(0, entry.rect.left)
          this.#scrollY = Math.max(0, entry.rect.top)
          this.#scrollTarget = { left: this.#scrollX, top: this.#scrollY }
        }
      }
    }
    return this.getSnapshot()
  }

  /** Updates the hovered node id without altering selection. */
  hover(nodeId: string | undefined): ICanvasHighlightSnapshot {
    this.#hoveredId = nodeId
    return this.getSnapshot()
  }

  /** Updates the active canvas scroll offset and returns realigned highlight boxes. */
  scrollTo(scrollX: number, scrollY: number): ICanvasHighlightSnapshot {
    this.#scrollX = scrollX
    this.#scrollY = scrollY
    return this.getSnapshot()
  }

  /** Applies post-HMR layout changes and returns updated highlight boxes aligned to new rects. */
  applyHmrLayouts(entries: readonly INodeLayoutEntry[]): ICanvasHighlightSnapshot {
    this.setLayouts(entries)
    return this.getSnapshot()
  }

  /** Returns the current viewport-relative highlight snapshot. */
  getSnapshot(): ICanvasHighlightSnapshot {
    /** Selected layout entry, if present. */
    const sel = this.#selectedId !== undefined ? this.#layouts.get(this.#selectedId) : undefined
    /** Hovered layout entry (suppressed when identical to selected node). */
    const hov =
      this.#hoveredId !== undefined && this.#hoveredId !== this.#selectedId
        ? this.#layouts.get(this.#hoveredId)
        : undefined
    return {
      selected:
        sel === undefined
          ? undefined
          : {
              id: sel.id,
              part: sel.part,
              label: `${sel.id} · ${sel.part}`,
              rect: toViewportRect(sel.rect, this.#scrollX, this.#scrollY)
            },
      hovered:
        hov === undefined
          ? undefined
          : {
              id: hov.id,
              part: hov.part,
              label: `${hov.id} · ${hov.part}`,
              rect: toViewportRect(hov.rect, this.#scrollX, this.#scrollY)
            },
      ...(this.#scrollTarget !== undefined ? { scrollIntoViewTarget: this.#scrollTarget } : {})
    }
  }
}
