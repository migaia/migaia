/**
 * Stateful controller for `graphics:graph-map` (`parts/graph-map/controller.ts`): Manages WebGL2
 * instanced rendering with automatic Canvas2D fallback, O(1) spatial-grid pointer picking, keyboard
 * edge navigation, reduced-motion / hidden-tab animation pausing, and theme palette selection.
 */
import { frames, prefersReducedMotion } from '../../scheduler.ts'
import { resolveTokenPalette, subscribeThemeChange } from '../../material-runtime.ts'
import { computeRadialGraphLayout, SpatialPickGrid } from './layout.ts'
import {
  DARK_GRAPH_PALETTE,
  LIGHT_GRAPH_PALETTE,
  type IGraphMapData,
  type IGraphMapEventDetail,
  type IGraphMapLayout,
  type IGraphMapLayoutNode,
  type IGraphMapPalette,
  type IRgbaTuple
} from './types.ts'
import {
  GraphMapWebGLRenderer,
  resolveEdgeColor,
  resolveNodeColor,
  type IGraphRenderHighlights
} from './webgl.ts'

/** Live parameters synchronized from React props into `GraphMapController`. */
export type IGraphMapControllerParams = {
  readonly graph?: IGraphMapData
  readonly focus?: readonly string[]
  readonly highlight?: readonly string[]
  readonly trail?: readonly string[]
  readonly pulse?: readonly string[]
  readonly selection?: string
  readonly theme?: 'dark' | 'light'
  readonly width: number
  readonly height: number
  readonly onHover?: (detail: IGraphMapEventDetail) => void
  readonly onSelect?: (detail: IGraphMapEventDetail) => void
  readonly onFocus?: (detail: IGraphMapEventDetail) => void
  readonly onOpen?: (detail: IGraphMapEventDetail) => void
}

/** Formats an `[r, g, b, a]` tuple in `[0, 1]` into a CSS `rgba(...)` string for Canvas2D. */
function rgbaCss(c: IRgbaTuple): string {
  return `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${c[3].toFixed(3)})`
}

/** Draws the identical radial layout onto a Canvas2D context when WebGL2 is unavailable. */
function renderCanvas2d(
  ctx: CanvasRenderingContext2D,
  layout: IGraphMapLayout,
  width: number,
  height: number,
  palette: IGraphMapPalette,
  hi: IGraphRenderHighlights
): void {
  ctx.clearRect(0, 0, width, height)
  ctx.fillStyle = rgbaCss(palette.backgroundRgba)
  ctx.fillRect(0, 0, width, height)

  ctx.lineWidth = 1
  for (const edge of layout.edges) {
    const from = layout.nodes[edge.fromIndex]
    const to = layout.nodes[edge.toIndex]
    ctx.strokeStyle = rgbaCss(resolveEdgeColor(edge.fromId, edge.toId, palette, hi))
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    ctx.lineTo(to.x, to.y)
    ctx.stroke()
  }

  for (const node of layout.nodes) {
    const pulseScale = hi.pulse.has(node.id) ? 1 + 0.35 * Math.sin(hi.pulsePhase * Math.PI * 2) : 1
    ctx.fillStyle = rgbaCss(resolveNodeColor(node.id, palette, hi))
    ctx.beginPath()
    ctx.arc(node.x, node.y, node.radius * pulseScale, 0, Math.PI * 2)
    ctx.fill()
  }
}

/** Converts a layout node into the public `IGraphMapEventDetail` shape. */
function detailOf(node: IGraphMapLayoutNode | undefined): IGraphMapEventDetail {
  return node === undefined ? { id: null } : { id: node.id, kind: node.kind, label: node.label }
}

/** Owns one `graphics:graph-map` canvas lifecycle, picking grid, and keyboard/pointer listeners. */
export class GraphMapController {
  /** Wrapper element exposing `data-graph-*` verification attributes. */
  readonly #host: HTMLDivElement
  /** Target `<canvas>` element. */
  readonly #canvas: HTMLCanvasElement
  /** Uniform O(1) spatial hash grid for pointer hit testing. */
  readonly #grid = new SpatialPickGrid()
  /** Active parameters mirrored from React props. */
  #params: IGraphMapControllerParams
  /** Active deterministic layout. */
  #layout: IGraphMapLayout
  /** WebGL2 instanced renderer when available. */
  #webgl: GraphMapWebGLRenderer | null = null
  /** Fallback Canvas2D context when WebGL2 is unavailable. */
  #ctx2d: CanvasRenderingContext2D | null = null
  /** Currently hovered node id tracked to avoid duplicate hover emissions. */
  #hoveredId: string | null = null
  /** Currently focused node id for keyboard edge walking. */
  #focusedId: string | undefined
  /** Active pulse animation phase in `[0, 1)`. */
  #pulsePhase = 0
  /** Active `FrameScheduler` unsubscribe callback when pulsing. */
  #unsubscribe: (() => void) | undefined
  /** Cleanup callbacks registered for DOM and visibility listeners. */
  readonly #cleanups: (() => void)[] = []
  /** True after disposal. */
  #disposed = false
  /** Forwarding pointermove listener for O(1) hover picking. */
  readonly #onPointerMove = (ev: PointerEvent): void => this.#handlePointerMove(ev)
  /** Forwarding click listener for node selection. */
  readonly #onClick = (ev: MouseEvent): void => this.#handleClick(ev)
  /** Forwarding dblclick listener for opening a node. */
  readonly #onDblClick = (ev: MouseEvent): void => this.#handleDblClick(ev)
  /** Forwarding keydown listener for keyboard edge navigation. */
  readonly #onKeyDown = (ev: KeyboardEvent): void => this.#handleKeyDown(ev)
  /** Forwarding visibilitychange listener pausing animation when tab is hidden. */
  readonly #onVisibility = (): void => this.#syncAnimationLoop()

  /** Creates a graph-map controller bound to `host` and `canvas`. */
  constructor(host: HTMLDivElement, canvas: HTMLCanvasElement, params: IGraphMapControllerParams) {
    this.#host = host
    this.#canvas = canvas
    this.#params = params
    this.#focusedId = params.selection
    this.#layout = computeRadialGraphLayout(params.graph, params.width, params.height)
    this.#grid.rebuild(this.#layout.nodes)
  }

  /** Initializes WebGL2 (or Canvas2D fallback), attaches listeners, and renders the first frame. */
  start(): () => void {
    this.#initContext()
    this.#attachEvents()
    this.#cleanups.push(subscribeThemeChange(() => this.#renderOnce()))
    this.#syncCanvasSize()
    this.#renderOnce()
    this.#syncAnimationLoop()
    this.#host.dataset.graphReady = 'true'
    return () => this.dispose()
  }

  /** Updates graph data, highlight sets, selection, theme, or dimensions cleanly. */
  updateParams(next: IGraphMapControllerParams): void {
    if (this.#disposed) return
    /** Whether node positions need recomputing. */
    const needsLayout =
      next.graph !== this.#params.graph ||
      next.width !== this.#params.width ||
      next.height !== this.#params.height
    this.#params = next
    if (next.selection !== undefined) this.#focusedId = next.selection
    if (needsLayout) {
      this.#layout = computeRadialGraphLayout(next.graph, next.width, next.height)
      this.#grid.rebuild(this.#layout.nodes)
      this.#syncCanvasSize()
    }
    this.#renderOnce()
    this.#syncAnimationLoop()
  }

  /** Stops animation, removes event listeners, and disposes WebGL2 resources. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#stopAnimation()
    for (const fn of this.#cleanups) fn()
    this.#cleanups.length = 0
    this.#webgl?.dispose()
    this.#webgl = null
    this.#ctx2d = null
  }

  /** Selects WebGL2 instanced rendering or falls back seamlessly to Canvas2D. */
  #initContext(): void {
    const gl = this.#canvas.getContext('webgl2', { antialias: true, alpha: true })
    if (gl !== null) {
      const renderer = GraphMapWebGLRenderer.create(gl)
      if (renderer !== null) {
        this.#webgl = renderer
        this.#host.dataset.graphMode = 'webgl2'
        return
      }
    }
    this.#ctx2d = this.#canvas.getContext('2d')
    this.#host.dataset.graphMode = 'canvas2d'
  }

  /** Synchronizes canvas backing dimensions with devicePixelRatio and CSS size. */
  #syncCanvasSize(): void {
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1)
    const targetW = Math.max(1, Math.round(this.#params.width * dpr))
    const targetH = Math.max(1, Math.round(this.#params.height * dpr))
    if (this.#canvas.width !== targetW || this.#canvas.height !== targetH) {
      this.#canvas.width = targetW
      this.#canvas.height = targetH
    }
    if (this.#ctx2d !== null) {
      this.#ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
  }

  /** Attaches pointer, keyboard, and document visibility listeners. */
  #attachEvents(): void {
    this.#canvas.addEventListener('pointermove', this.#onPointerMove)
    this.#canvas.addEventListener('click', this.#onClick)
    this.#canvas.addEventListener('dblclick', this.#onDblClick)
    this.#host.addEventListener('keydown', this.#onKeyDown)
    document.addEventListener('visibilitychange', this.#onVisibility)
    this.#cleanups.push(
      () => this.#canvas.removeEventListener('pointermove', this.#onPointerMove),
      () => this.#canvas.removeEventListener('click', this.#onClick),
      () => this.#canvas.removeEventListener('dblclick', this.#onDblClick),
      () => this.#host.removeEventListener('keydown', this.#onKeyDown),
      () => document.removeEventListener('visibilitychange', this.#onVisibility)
    )
  }

  /** Translates a pointer event into canvas-local CSS coordinates and picks in O(1). */
  #pickEvent(ev: {
    readonly clientX: number
    readonly clientY: number
  }): IGraphMapLayoutNode | undefined {
    const rect = this.#canvas.getBoundingClientRect()
    return this.#grid.pick(ev.clientX - rect.left, ev.clientY - rect.top)
  }

  /** Handles pointer hover picking and triggers `onHover` when the target changes. */
  #handlePointerMove(ev: PointerEvent): void {
    const hit = this.#pickEvent(ev)
    const nextId = hit?.id ?? null
    if (nextId === this.#hoveredId) return
    this.#hoveredId = nextId
    this.#params.onHover?.(detailOf(hit))
    this.#renderOnce()
  }

  /** Handles pointer click selection and triggers `onSelect`. */
  #handleClick(ev: MouseEvent): void {
    const hit = this.#pickEvent(ev)
    this.#focusedId = hit?.id
    this.#params.onSelect?.(detailOf(hit))
    this.#renderOnce()
  }

  /** Handles double-click open action and triggers `onOpen`. */
  #handleDblClick(ev: MouseEvent): void {
    const hit = this.#pickEvent(ev)
    if (hit !== undefined) this.#params.onOpen?.(detailOf(hit))
  }

  /** Handles Arrow edge-walking, Enter open, and Escape clear keyboard interactions. */
  #handleKeyDown(ev: KeyboardEvent): void {
    if (ev.key === 'Escape') {
      this.#focusedId = undefined
      this.#params.onSelect?.({ id: null })
      this.#renderOnce()
      return
    }
    if (ev.key === 'Enter') {
      const idx =
        this.#focusedId !== undefined ? this.#layout.indexById.get(this.#focusedId) : undefined
      if (idx !== undefined) this.#params.onOpen?.(detailOf(this.#layout.nodes[idx]))
      return
    }
    if (
      ev.key !== 'ArrowRight' &&
      ev.key !== 'ArrowDown' &&
      ev.key !== 'ArrowLeft' &&
      ev.key !== 'ArrowUp'
    ) {
      return
    }
    ev.preventDefault()
    if (this.#layout.nodes.length === 0) return
    /** Forward (+1) or backward (-1) step direction. */
    const step = ev.key === 'ArrowRight' || ev.key === 'ArrowDown' ? 1 : -1
    let nextNode: IGraphMapLayoutNode | undefined
    if (this.#focusedId !== undefined) {
      const adjacent = this.#layout.neighbors.get(this.#focusedId)
      if (adjacent !== undefined && adjacent.length > 0) {
        const targetId = adjacent[step > 0 ? 0 : adjacent.length - 1]
        const targetIdx = this.#layout.indexById.get(targetId)
        if (targetIdx !== undefined) nextNode = this.#layout.nodes[targetIdx]
      }
      if (nextNode === undefined) {
        const curIdx = this.#layout.indexById.get(this.#focusedId) ?? 0
        const len = this.#layout.nodes.length
        nextNode = this.#layout.nodes[(curIdx + step + len) % len]
      }
    } else {
      nextNode = this.#layout.nodes[0]
    }
    if (nextNode === undefined) return
    this.#focusedId = nextNode.id
    const detail = detailOf(nextNode)
    this.#params.onFocus?.(detail)
    this.#params.onSelect?.(detail)
    this.#renderOnce()
  }

  /**
   * Starts or stops the pulse animation loop according to visibility, reduced motion, and pulse
   * ids.
   */
  #syncAnimationLoop(): void {
    const shouldAnimate =
      !this.#disposed &&
      (this.#params.pulse?.length ?? 0) > 0 &&
      !prefersReducedMotion() &&
      document.visibilityState !== 'hidden'
    this.#host.dataset.graphAnimating = shouldAnimate ? 'true' : 'false'
    if (shouldAnimate && this.#unsubscribe === undefined) {
      this.#unsubscribe = frames.subscribe((now) => this.#tickPulse(now))
    } else if (!shouldAnimate) {
      this.#stopAnimation()
    }
  }

  /** Halts the active pulse frame subscription. */
  #stopAnimation(): void {
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
  }

  /** Advances pulse phase and redraws while pulsing is active. */
  #tickPulse(now: number): void {
    if (this.#disposed) return
    this.#pulsePhase = (now % 900) / 900
    this.#renderOnce()
  }

  /** Builds highlight sets and renders one frame via WebGL2 instancing or Canvas2D fallback. */
  #renderOnce(): void {
    const active = new Set<string>()
    for (const id of this.#params.focus ?? []) active.add(id)
    for (const id of this.#params.highlight ?? []) active.add(id)
    if (this.#params.selection !== undefined) active.add(this.#params.selection)
    if (this.#focusedId !== undefined) active.add(this.#focusedId)
    if (this.#hoveredId !== null) active.add(this.#hoveredId)
    const trail = new Set<string>(this.#params.trail ?? [])
    const pulse = new Set<string>(this.#params.pulse ?? [])
    const hi: IGraphRenderHighlights = {
      active,
      trail,
      pulse,
      hasFocus: active.size > 0 || trail.size > 0,
      pulsePhase: this.#pulsePhase
    }
    const palette = this.#params.theme === 'light' ? LIGHT_GRAPH_PALETTE : DARK_GRAPH_PALETTE
    let drawCalls = 0
    if (this.#webgl !== null) {
      drawCalls = this.#webgl.render(
        this.#layout,
        this.#params.width,
        this.#params.height,
        palette,
        hi
      )
    } else if (this.#ctx2d !== null) {
      renderCanvas2d(
        this.#ctx2d,
        this.#layout,
        this.#params.width,
        this.#params.height,
        palette,
        hi
      )
      drawCalls = 1
    }
    const tokens = resolveTokenPalette(this.#host)
    this.#host.dataset.graphNodes = String(this.#layout.nodes.length)
    this.#host.dataset.graphDrawCalls = String(drawCalls)
    this.#host.dataset.graphicsTokenAccent = tokens.accentCss
    this.#host.dataset.graphicsTokenBg = tokens.bgCss
  }
}

/** Mounts a `GraphMapController` inside a React effect and stores it on `controllerRef`. */
export function mountGraphMapController(
  host: HTMLDivElement | null,
  canvas: HTMLCanvasElement | null,
  params: IGraphMapControllerParams,
  controllerRef: { current: GraphMapController | null }
): (() => void) | undefined {
  if (!host || !canvas) return undefined
  const controller = new GraphMapController(host, canvas, params)
  controllerRef.current = controller
  return controller.start()
}
