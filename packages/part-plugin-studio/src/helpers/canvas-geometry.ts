/**
 * Declared helper unit (`defineHelper`): preview-iframe DOM geometry, hit-testing, container
 * resolution, 8px snapping with sibling alignment guides, and `HighlightTracker`.
 */
import type {
  IGuide,
  IHighlightRect,
  IHighlightSnapshot,
  INode,
  IOverlayBox,
  IPage
} from './types.ts'
import { GUIDE_SNAP, locate, lookupPart, snap, type IPartLookup } from './tree.ts'

/** Finds the `[data-node]` element for an id in the iframe document. */
export function findNodeElement(doc: Document, nodeId: string): HTMLElement | null {
  /** CSS-escaped attribute value for safe selector lookup. */
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(nodeId) : nodeId
  return doc.querySelector(`[data-node="${escaped}"]`) as HTMLElement | null
}

/** Measures a node element's bounding rect (handling `display: contents` wrappers). */
export function measureHostRect(doc: Document, host: HTMLElement): DOMRect {
  /** Default window for computed style lookup. */
  const view = doc.defaultView
  /** True when the dev marker wrapper uses `display: contents`. */
  const isContents = view
    ? view.getComputedStyle(host).display === 'contents'
    : host.style.display === 'contents'
  /** Actual painted element whose bounding box is measured. */
  const target = isContents ? ((host.firstElementChild as HTMLElement | null) ?? host) : host
  return target.getBoundingClientRect()
}

/**
 * Measures a node's highlight rect relative to the iframe viewport. A node rendered several times
 * (the rows of a list template share one `data-node`) gets the box around every rendered instance.
 */
export function measureNodeRect(doc: Document, nodeId: string): IHighlightRect | undefined {
  /** CSS-escaped attribute value for safe selector lookup. */
  const escaped =
    typeof CSS !== 'undefined' && typeof CSS.escape === 'function' ? CSS.escape(nodeId) : nodeId
  /** Every rendered instance of the node. */
  const hosts = doc.querySelectorAll<HTMLElement>(`[data-node="${escaped}"]`)
  if (hosts.length === 0) return undefined
  /** Union of the instances' boxes, as edges. */
  let left = Infinity
  let top = Infinity
  let right = -Infinity
  let bottom = -Infinity
  for (const host of hosts) {
    /** Bounding client rect of one instance. */
    const rect = measureHostRect(doc, host)
    if (rect.width === 0 && rect.height === 0) continue
    left = Math.min(left, rect.left)
    top = Math.min(top, rect.top)
    right = Math.max(right, rect.left + rect.width)
    bottom = Math.max(bottom, rect.top + rect.height)
  }
  if (left === Infinity) return undefined
  return {
    id: nodeId,
    part: hosts[0]?.getAttribute('data-part') ?? '',
    box: { left, top, width: right - left, height: bottom - top }
  }
}

/** Finds the closest `[data-node]` element at iframe viewport coordinates `(x, y)`. */
export function hitTestNode(doc: Document, x: number, y: number): HTMLElement | null {
  /** Deepest hit DOM element under the pointer. */
  const el = doc.elementFromPoint(x, y) as HTMLElement | null
  return el?.closest('[data-node]') as HTMLElement | null
}

/** Walks up from `startId` to find the nearest container node in `page`. */
export function nearestContainer(
  page: IPage,
  lookup: IPartLookup,
  startId: string | undefined
): INode {
  /** Current located ancestor cursor. */
  let cursor = startId ? locate(page.root, startId) : undefined
  while (cursor) {
    const unit = lookupPart(lookup, cursor.node.part)
    if (unit?.config?.container) return cursor.node
    cursor = cursor.parent ? locate(page.root, cursor.parent.id) : undefined
  }
  return page.root
}

/** Computes snapped `x`/`y` and sibling alignment guides for a dragged free-layout child. */
export function snapWithGuides(
  rawX: number,
  rawY: number,
  w: number,
  h: number,
  siblings: readonly IOverlayBox[],
  free: boolean
): { readonly x: number; readonly y: number; readonly guides: readonly IGuide[] } {
  /** Snapped x coordinate. */
  let x = snap(rawX, free)
  /** Snapped y coordinate. */
  let y = snap(rawY, free)
  /** Active sibling alignment guide lines. */
  const guides: IGuide[] = []
  if (free) return { x, y, guides }
  for (const s of siblings) {
    /** Fixed 3-edge horizontal alignment candidates (left, right, center). */
    const xPairs: readonly [number, number][] = [
      [x, s.left],
      [x + w, s.left + s.width],
      [x + w / 2, s.left + s.width / 2]
    ]
    for (const [edge, target] of xPairs) {
      if (Math.abs(edge - target) <= GUIDE_SNAP) {
        x += Math.round(target - edge)
        guides.push({ axis: 'x', at: target })
        break
      }
    }
    /** Fixed 3-edge vertical alignment candidates (top, bottom, middle). */
    const yPairs: readonly [number, number][] = [
      [y, s.top],
      [y + h, s.top + s.height],
      [y + h / 2, s.top + s.height / 2]
    ]
    for (const [edge, target] of yPairs) {
      if (Math.abs(edge - target) <= GUIDE_SNAP) {
        y += Math.round(target - edge)
        guides.push({ axis: 'y', at: target })
        break
      }
    }
  }
  return { x, y, guides }
}

/** Tracks selected and hovered node geometry inside one preview iframe. */
export class HighlightTracker {
  /** Callback notified with measured highlight rects. */
  readonly #onUpdate: (snapshot: IHighlightSnapshot) => void
  /** Callback notified when the iframe DOM mutates (HMR paint telemetry). */
  readonly #onMutation: () => void
  /** Attached iframe element. */
  #iframe: HTMLIFrameElement | null = null
  /** Attached iframe document. */
  #doc: Document | null = null
  /** Active selected node id. */
  #selectedId: string | undefined
  /** Active hovered node id. */
  #hoveredId: string | undefined
  /** ResizeObserver watching the iframe and document root. */
  #resizeObserver: ResizeObserver | null = null
  /** MutationObserver watching DOM mutations inside the iframe. */
  #mutationObserver: MutationObserver | null = null
  /** Pending animation frame handle throttling measurements. */
  #rafId: number | undefined

  /** Stable scroll/resize listener reference matching attach and detach. */
  readonly #handleScroll = (): void => {
    this.scheduleMeasure()
  }

  /** Stable animation frame callback executing one measurement pass. */
  readonly #handleRaf = (): void => {
    this.#rafId = undefined
    this.#measureNow()
  }

  /** Stable MutationObserver callback notifying paint listeners and re-measuring. */
  readonly #handleMutation = (): void => {
    this.#onMutation()
    this.scheduleMeasure()
  }

  /** Creates a tracker pushing measured boxes to `onUpdate`. */
  constructor(onUpdate: (snapshot: IHighlightSnapshot) => void, onMutation: () => void) {
    this.#onUpdate = onUpdate
    this.#onMutation = onMutation
  }

  /** Attaches observers to a loaded iframe (detaches previous observers first). */
  attach(iframe: HTMLIFrameElement): void {
    this.detach()
    const doc = iframe.contentDocument
    if (!doc) return
    this.#iframe = iframe
    this.#doc = doc
    const win = iframe.contentWindow

    this.#resizeObserver = new ResizeObserver(this.#handleScroll)
    this.#resizeObserver.observe(iframe)
    if (doc.documentElement) this.#resizeObserver.observe(doc.documentElement)
    if (doc.body) this.#resizeObserver.observe(doc.body)

    doc.addEventListener('scroll', this.#handleScroll, true)
    win?.addEventListener('scroll', this.#handleScroll, true)
    win?.addEventListener('resize', this.#handleScroll)

    if (doc.body) {
      this.#mutationObserver = new MutationObserver(this.#handleMutation)
      this.#mutationObserver.observe(doc.body, {
        childList: true,
        subtree: true,
        attributes: true,
        characterData: true
      })
    }
    this.scheduleMeasure()
  }

  /** Updates tracked selected/hovered node ids and schedules one measurement. */
  setTargets(selectedId: string | undefined, hoveredId: string | undefined): void {
    this.#selectedId = selectedId
    this.#hoveredId = hoveredId
    this.scheduleMeasure()
  }

  /** Schedules a single rAF-throttled measurement pass. */
  scheduleMeasure(): void {
    if (this.#rafId !== undefined) return
    this.#rafId = requestAnimationFrame(this.#handleRaf)
  }

  /** Disconnects all observers, listeners, and pending animation frames. */
  detach(): void {
    if (this.#rafId !== undefined) {
      cancelAnimationFrame(this.#rafId)
      this.#rafId = undefined
    }
    this.#resizeObserver?.disconnect()
    this.#resizeObserver = null
    this.#mutationObserver?.disconnect()
    this.#mutationObserver = null
    if (this.#doc) {
      this.#doc.removeEventListener('scroll', this.#handleScroll, true)
      const win = this.#iframe?.contentWindow
      win?.removeEventListener('scroll', this.#handleScroll, true)
      win?.removeEventListener('resize', this.#handleScroll)
    }
    this.#iframe = null
    this.#doc = null
  }

  /** Measures selected and hovered boxes cleanly (missing nodes clear). */
  #measureNow(): void {
    const doc = this.#doc
    if (!doc) {
      this.#onUpdate({})
      return
    }
    const selected = this.#selectedId ? measureNodeRect(doc, this.#selectedId) : undefined
    const hovered =
      this.#hoveredId && this.#hoveredId !== this.#selectedId
        ? measureNodeRect(doc, this.#hoveredId)
        : undefined
    this.#onUpdate({ selected, hovered })
  }
}
