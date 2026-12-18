/**
 * Imperative 3D metadata graph controller (`GraphMap3dController`) using `three@0.187.0`
 * `InstancedMesh` + `LineSegments` with automatic perspective Canvas2D fallback, smooth orbit / pan
 * / zoom / fly-to, Obsidian-like hover & neighbour highlighting, and live CSS token reactivity.
 */
import * as THREE from 'three'
import {
  along,
  cameraAxes,
  fitGraph3dFrame,
  graph3dLabelLeft,
  GRAPH3D_FOV_DEG,
  GRAPH3D_MAX_DIST
} from './frame.ts'
import { frames, prefersReducedMotion } from '../../scheduler.ts'
import {
  resolveTokenPalette,
  subscribeThemeChange,
  type IMaterialTokenPalette,
  type IRgbaTuple
} from '../../material-runtime.ts'
import {
  compute3dShellLayout,
  computeGraph3dVisibility,
  SHELL_RADII,
  type IGraph3dVisibility
} from './layout.ts'
import type {
  IGraph3dData,
  IGraph3dEventDetail,
  IGraph3dLayout,
  IGraph3dLayoutNode
} from './types.ts'

/** Parameters passed from `GraphicsGraphMap3d` to `GraphMap3dController`. */
export type IGraph3dControllerParams = {
  readonly graph?: IGraph3dData
  readonly selection?: string
  readonly localGraphDepth?: number
  readonly searchQuery?: string
  readonly kindFilters?: readonly string[]
  readonly agentTrail?: readonly string[]
  readonly humanFocus?: readonly string[]
  readonly width: number
  readonly height: number
  readonly onHover?: (detail: IGraph3dEventDetail) => void
  readonly onSelect?: (detail: IGraph3dEventDetail) => void
  readonly onOpen?: (detail: IGraph3dEventDetail) => void
}

/**
 * Projects a world point onto the canvas in CSS pixels, exactly where the scene camera draws it:
 * same orbit axes and same vertical field. Labels, tooltip and clicks rely on this match.
 */
function projectPoint(
  px: number,
  py: number,
  pz: number,
  tx: number,
  ty: number,
  tz: number,
  yaw: number,
  pitch: number,
  dist: number,
  width: number,
  height: number
): { readonly sx: number; readonly sy: number; readonly depth: number; readonly scale: number } {
  /** Offset of the point from the look-at point. */
  const [dx, dy, dz] = [px - tx, py - ty, pz - tz]
  /** Camera axes at the current orbit angles. */
  const axes = cameraAxes(yaw, pitch)
  /** Distance from the camera along its view direction. */
  const depth = dist - along(axes.back, dx, dy, dz)
  /** Pixels per world unit at that depth; zero behind or right at the camera. */
  const scale =
    depth > 8 ? height / 2 / Math.tan((GRAPH3D_FOV_DEG / 2) * (Math.PI / 180)) / depth : 0
  return {
    sx: width * 0.5 + along(axes.right, dx, dy, dz) * scale,
    sy: height * 0.5 - along(axes.up, dx, dy, dz) * scale,
    depth,
    scale
  }
}

/** Vibrant per-kind RGB colors for dark theme so every metadata kind is visually distinct. */
const KIND_COLORS_DARK: Readonly<Record<string, IRgbaTuple>> = {
  page: [0.38, 0.72, 0.98, 1],
  part: [0.68, 0.52, 0.98, 1],
  fragment: [0.78, 0.56, 0.94, 1],
  layout: [0.32, 0.8, 0.92, 1],
  store: [0.28, 0.84, 0.64, 1],
  derive: [0.34, 0.88, 0.8, 1],
  model: [0.96, 0.74, 0.32, 1],
  context: [0.52, 0.58, 0.98, 1],
  resource: [0.98, 0.56, 0.36, 1],
  effect: [0.96, 0.44, 0.64, 1],
  hook: [0.88, 0.46, 0.88, 1],
  helper: [0.64, 0.86, 0.36, 1],
  theme: [0.96, 0.84, 0.38, 1],
  style: [0.9, 0.66, 0.5, 1],
  errors: [0.96, 0.42, 0.42, 1],
  messages: [0.44, 0.78, 0.96, 1],
  node: [0.54, 0.7, 0.9, 1]
}

/** High-contrast per-kind RGB colors for light theme. */
const KIND_COLORS_LIGHT: Readonly<Record<string, IRgbaTuple>> = {
  page: [0.12, 0.45, 0.85, 1],
  part: [0.46, 0.28, 0.82, 1],
  fragment: [0.55, 0.32, 0.76, 1],
  layout: [0.08, 0.52, 0.68, 1],
  store: [0.08, 0.56, 0.38, 1],
  derive: [0.06, 0.58, 0.52, 1],
  model: [0.76, 0.48, 0.06, 1],
  context: [0.3, 0.36, 0.82, 1],
  resource: [0.8, 0.32, 0.12, 1],
  effect: [0.78, 0.2, 0.42, 1],
  hook: [0.66, 0.22, 0.66, 1],
  helper: [0.34, 0.58, 0.12, 1],
  theme: [0.72, 0.56, 0.08, 1],
  style: [0.62, 0.36, 0.2, 1],
  errors: [0.78, 0.18, 0.18, 1],
  messages: [0.16, 0.48, 0.76, 1],
  node: [0.28, 0.44, 0.68, 1]
}

/** Returns token RGB tuple for a node kind with distinct dark/light per-kind colors. */
export function colorTupleForNode(
  node: IGraph3dLayoutNode,
  palette: IMaterialTokenPalette,
  highlighted: boolean,
  dimmed: boolean
): IRgbaTuple {
  if (highlighted) return palette.accent
  const isLight = 0.2126 * palette.bg[0] + 0.7152 * palette.bg[1] + 0.0722 * palette.bg[2] > 0.55
  const table = isLight ? KIND_COLORS_LIGHT : KIND_COLORS_DARK
  const base = node.kind === 'project' ? palette.accent : (table[node.kind] ?? palette.indigo)
  if (!dimmed) return base
  return [
    base[0] * 0.35 + palette.bg[0] * 0.65,
    base[1] * 0.35 + palette.bg[1] * 0.65,
    base[2] * 0.35 + palette.bg[2] * 0.65,
    0.4
  ]
}

/** Converts normalized `[r, g, b, a]` tuple into a CSS `rgba(...)` string. */
function rgbaCss(c: IRgbaTuple, alphaOverride?: number): string {
  const a = alphaOverride ?? c[3]
  return `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${a})`
}

/** Builds an `IGraph3dEventDetail` payload from an optional layout node. */
function detailOf(node: IGraph3dLayoutNode | undefined): IGraph3dEventDetail {
  if (node === undefined) return { id: null }
  return { id: node.id, kind: node.kind, label: node.label, address: node.address }
}

/** Whether two kind filter lists name the same kinds in the same order, in O(n). */
function sameKinds(a: readonly string[] | undefined, b: readonly string[] | undefined): boolean {
  if (a === b) return true
  if (a === undefined || b === undefined || a.length !== b.length) return false
  for (let i = 0; i < a.length; i += 1) if (a[i] !== b[i]) return false
  return true
}

/** Share of the remaining distance a fly-to covers in one 60 Hz frame. */
const FLY_SHARE_PER_FRAME = 0.16

/** Length of one 60 Hz frame in milliseconds; fly-to easing is defined against it. */
const FLY_FRAME_MS = 1000 / 60

/**
 * Share of the remaining distance a fly-to covers in `elapsedMs`. It equals `FLY_SHARE_PER_FRAME`
 * per 60 Hz frame and is compounded over longer gaps, so a flight takes the same wall time at any
 * frame rate: a busy machine with few frames arrives as soon as a 60 Hz screen does.
 */
function flyShare(elapsedMs: number): number {
  return 1 - (1 - FLY_SHARE_PER_FRAME) ** (Math.max(0, elapsedMs) / FLY_FRAME_MS)
}

/** Maximum top-degree background labels considered per frame (O(V) bounded selection). */
const MAX_TOP_DEGREE_LABELS = 10

/** Axis-aligned screen-space bounding box for label collision avoidance. */
type ILabelBox = {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
}

/** Returns true when `candidate` overlaps any already-placed screen-space label box. */
function overlapsAnyBox(candidate: ILabelBox, placed: readonly ILabelBox[]): boolean {
  for (const b of placed) {
    if (candidate.x1 < b.x2 && candidate.x2 > b.x1 && candidate.y1 < b.y2 && candidate.y2 > b.y1) {
      return true
    }
  }
  return false
}

/** Collects up to `limit` highest-degree visible nodes in O(V * limit) without sorting. */
function selectTopDegreeNodes(
  nodes: readonly IGraph3dLayoutNode[],
  visibleIds: ReadonlySet<string>,
  excludeIds: ReadonlySet<string>,
  limit: number
): IGraph3dLayoutNode[] {
  const top: IGraph3dLayoutNode[] = []
  for (const node of nodes) {
    if (!visibleIds.has(node.id) || excludeIds.has(node.id)) continue
    if (top.length < limit) {
      top.push(node)
      continue
    }
    let minIdx = 0
    for (let i = 1; i < top.length; i += 1) {
      if (top[i].degree < top[minIdx].degree) minIdx = i
    }
    if (node.degree > top[minIdx].degree) {
      top[minIdx] = node
    }
  }
  return top
}

/** Builds subtle ground orbit rings and polar reference lines for 3D spatial grounding. */
function buildGroundReferenceGroup(palette: IMaterialTokenPalette): THREE.Group {
  const group = new THREE.Group()
  const ringMat = new THREE.LineBasicMaterial({
    color: new THREE.Color(palette.lineSoft[0], palette.lineSoft[1], palette.lineSoft[2]),
    transparent: true,
    opacity: 0.28
  })
  const yPlane = -28
  const segments = 64
  for (let s = 1; s < SHELL_RADII.length; s += 1) {
    const r = SHELL_RADII[s]
    const pts = new Float32Array(segments * 6)
    for (let i = 0; i < segments; i += 1) {
      const a0 = (i / segments) * Math.PI * 2
      const a1 = ((i + 1) / segments) * Math.PI * 2
      const off = i * 6
      pts[off] = Math.cos(a0) * r
      pts[off + 1] = yPlane
      pts[off + 2] = Math.sin(a0) * r
      pts[off + 3] = Math.cos(a1) * r
      pts[off + 4] = yPlane
      pts[off + 5] = Math.sin(a1) * r
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pts, 3))
    group.add(new THREE.LineSegments(geo, ringMat))
  }
  return group
}

/** Three.js WebGL2 + Canvas2D fallback controller for `graphics:graph-map-3d`. */
export class GraphMap3dController {
  /** Wrapper element hosting focus, hover tooltip, and `data-graph3d-*` attributes. */
  readonly #host: HTMLElement
  /** Backing `<canvas>` rendered by Three.js WebGLRenderer or Canvas2D fallback. */
  readonly #canvas: HTMLCanvasElement
  /** Optional transparent 2D overlay canvas for collision-avoided labels. */
  readonly #labelCanvas: HTMLCanvasElement | null
  /** Optional compact top-down minimap canvas. */
  readonly #minimapCanvas: HTMLCanvasElement | null
  /** Floating hover label element positioned over the hovered node. */
  readonly #tooltip: HTMLElement
  /** Active component parameters. */
  #params: IGraph3dControllerParams
  /** Deterministic 3D layout for the current graph. */
  #layout: IGraph3dLayout
  /** Active filtered visibility set. */
  #visibility: IGraph3dVisibility
  /** Active CSS token palette. */
  #palette: IMaterialTokenPalette
  /** Active Three.js renderer, or `null` when running Canvas2D fallback. */
  #renderer: THREE.WebGLRenderer | null = null
  /** Three.js scene graph. */
  #scene: THREE.Scene | null = null
  /** Three.js perspective camera. */
  #camera: THREE.PerspectiveCamera | null = null
  /** Instanced node mesh. */
  #instancedMesh: THREE.InstancedMesh | null = null
  /** Edge line segments geometry. */
  #lineSegments: THREE.LineSegments | null = null
  /** Instanced directional arrowheads on edges incident to selected/hovered node. */
  #arrowMesh: THREE.InstancedMesh | null = null
  /** Ground orbit rings for spatial depth reference. */
  #referenceGroup: THREE.Group | null = null
  /** Canvas2D fallback context when WebGL2 is unavailable. */
  #ctx2d: CanvasRenderingContext2D | null = null
  /** Camera orbit yaw angle in radians. */
  #yaw = 0.45
  /** Camera orbit pitch angle in radians. */
  #pitch = 0.28
  /** Camera orbit distance in world units. */
  #dist = 220
  /** Current camera look-at target `(x, y, z)`. */
  #target: [number, number, number] = [0, 0, 0]
  /** Desired fly-to target `(x, y, z)` interpolated smoothly on selection. */
  #goalTarget: [number, number, number] = [0, 0, 0]
  /** Desired fly-to distance. */
  #goalDist = 220
  /** Cell size the canvases were last sized for; another size means they must be sized again. */
  #drawnSize = { width: 0, height: 0 }
  /** Currently hovered node id. */
  #hoveredId: string | null = null
  /** Currently selected node id. */
  #selectedId: string | undefined
  /** Internal neighborhood depth activated by double-clicking a node. */
  #localFocusDepth: number | undefined
  /** Pointer drag state for orbit/pan gestures. */
  #drag: { x: number; y: number; moved: boolean; pan: boolean } | null = null
  /** Unsubscribe handle for shared `FrameScheduler` during fly-to animation. */
  #unsubFrame: (() => void) | undefined
  /** Frame time of the previous fly-to step, or undefined before the first step of a flight. */
  #lastFlyTime: number | undefined
  /** Event listener and observer cleanups. */
  readonly #cleanups: (() => void)[] = []
  /** Whether the controller has been disposed. */
  #disposed = false

  constructor(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    tooltip: HTMLElement,
    params: IGraph3dControllerParams,
    labelCanvas: HTMLCanvasElement | null = null,
    minimapCanvas: HTMLCanvasElement | null = null
  ) {
    this.#host = host
    this.#canvas = canvas
    this.#tooltip = tooltip
    this.#labelCanvas = labelCanvas
    this.#minimapCanvas = minimapCanvas
    this.#params = params
    this.#selectedId = params.selection
    this.#palette = resolveTokenPalette(host)
    this.#layout = compute3dShellLayout(params.graph)
    this.#visibility = computeGraph3dVisibility(
      this.#layout,
      this.#selectedId,
      this.#effectiveDepth(),
      params.kindFilters,
      params.searchQuery
    )
  }

  /** Effective local-graph BFS depth combining prop and double-click neighborhood focus. */
  #effectiveDepth(): number | undefined {
    return this.#params.localGraphDepth ?? this.#localFocusDepth
  }

  /** Adjusts camera orbit distance by `delta` and repaints. */
  zoomBy(delta: number): void {
    if (this.#disposed) return
    this.#dist = Math.max(45, Math.min(GRAPH3D_MAX_DIST, this.#dist + delta))
    this.#goalDist = this.#dist
    this.#syncCamera()
    this.#renderOnce()
  }

  /** Resets orbit camera, target, and double-click neighborhood filter to default view. */
  resetView(): void {
    if (this.#disposed) return
    this.#localFocusDepth = undefined
    this.#yaw = 0.45
    this.#pitch = 0.28
    this.#goalTarget = [0, 0, 0]
    this.#goalDist = 220
    this.#visibility = computeGraph3dVisibility(
      this.#layout,
      this.#selectedId,
      this.#effectiveDepth(),
      this.#params.kindFilters,
      this.#params.searchQuery
    )
    this.#stopAnimation()
    this.#frameVisible(false)
    this.#rebuildGeometry()
    this.#renderOnce()
  }

  /** Initializes Three.js (or Canvas2D fallback), ResizeObserver, listeners, and initial frame. */
  start(): () => void {
    this.#initRenderer()
    this.#attachEvents()
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(() => this.#handleResize())
      ro.observe(this.#host)
      this.#cleanups.push(() => ro.disconnect())
    }
    this.#cleanups.push(
      subscribeThemeChange(() => {
        this.#palette = resolveTokenPalette(this.#host)
        this.#rebuildGeometry()
        this.#renderOnce()
      })
    )
    this.#rebuildGeometry()
    this.#frameVisible(false)
    this.#renderOnce()
    return () => this.dispose()
  }

  /** Follows a new cell size: resizes the canvases and fits the visible nodes to the new shape. */
  #handleResize(): void {
    if (this.#disposed) return
    /** Size of the cell now. */
    const size = this.#measuredSize()
    if (size.width === this.#drawnSize.width && size.height === this.#drawnSize.height) return
    this.#syncSize()
    this.#frameVisible(false)
    this.#renderOnce()
  }

  /** Updates props, recalculates layout/visibility, flies to new selection, and repaints. */
  update(next: IGraph3dControllerParams): void {
    if (this.#disposed) return
    const graphChanged = next.graph !== this.#params.graph
    const sizeChanged = next.width !== this.#params.width || next.height !== this.#params.height
    const prevSel = this.#selectedId
    /** Whether a prop that decides which nodes show changed, so the view must be framed again. */
    const filterChanged =
      next.localGraphDepth !== this.#params.localGraphDepth ||
      !sameKinds(next.kindFilters, this.#params.kindFilters) ||
      next.searchQuery !== this.#params.searchQuery
    /** Whether the caller set or cleared the selection; a click inside the map keeps its own. */
    const selectionGiven = next.selection !== this.#params.selection
    this.#params = next
    if (selectionGiven || next.selection !== undefined) this.#selectedId = next.selection
    if (selectionGiven && next.selection === undefined) this.#localFocusDepth = undefined
    if (graphChanged) this.#layout = compute3dShellLayout(next.graph)
    this.#visibility = computeGraph3dVisibility(
      this.#layout,
      this.#selectedId,
      this.#effectiveDepth(),
      next.kindFilters,
      next.searchQuery
    )
    if (sizeChanged) this.#syncSize()
    /** Whether the selection moved to another node. */
    const selectionChanged = this.#selectedId !== prevSel
    if (
      selectionChanged &&
      this.#selectedId !== undefined &&
      this.#effectiveDepth() === undefined
    ) {
      // The whole graph shows, so the selection changes no visibility: move in on the node.
      this.#flyToNode(this.#selectedId)
    } else if (graphChanged || filterChanged || selectionChanged) {
      this.#frameVisible(true)
    }
    this.#palette = resolveTokenPalette(this.#host)
    this.#rebuildGeometry()
    this.#renderOnce()
  }

  /** Disposes Three.js GPU buffers, event listeners, and shared scheduler subscriptions. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#stopAnimation()
    for (const fn of this.#cleanups) fn()
    this.#cleanups.length = 0
    this.#disposeSceneObjects()
    this.#renderer?.dispose()
    this.#renderer = null
    this.#scene = null
    this.#camera = null
    this.#ctx2d = null
  }

  /** Initializes WebGL2 Three.js renderer or falls back seamlessly to Canvas2D. */
  #initRenderer(): void {
    const gl = this.#canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: false
    })
    if (gl !== null) {
      try {
        const renderer = new THREE.WebGLRenderer({
          canvas: this.#canvas,
          context: gl,
          antialias: true,
          alpha: true
        })
        renderer.setPixelRatio(Math.min(2, globalThis.devicePixelRatio || 1))
        renderer.setSize(this.#params.width, this.#params.height, false)
        const scene = new THREE.Scene()
        const camera = new THREE.PerspectiveCamera(
          GRAPH3D_FOV_DEG,
          Math.max(1, this.#params.width) / Math.max(1, this.#params.height),
          1,
          2000
        )
        const ambient = new THREE.AmbientLight(0xffffff, 0.72)
        const keyLight = new THREE.DirectionalLight(0xffffff, 0.75)
        keyLight.position.set(110, 150, 130)
        const rimLight = new THREE.DirectionalLight(0xaaccff, 0.35)
        rimLight.position.set(-120, -60, -100)
        scene.add(ambient, keyLight, rimLight)
        scene.fog = new THREE.FogExp2(
          new THREE.Color(this.#palette.bg[0], this.#palette.bg[1], this.#palette.bg[2]),
          0.0009
        )
        const refGroup = buildGroundReferenceGroup(this.#palette)
        scene.add(refGroup)
        this.#referenceGroup = refGroup
        this.#renderer = renderer
        this.#scene = scene
        this.#camera = camera
        this.#syncSize()
        this.#host.dataset.graph3dMode = 'webgl2'
        return
      } catch {
        // Fall through cleanly to Canvas2D fallback.
      }
    }
    this.#ctx2d = this.#canvas.getContext('2d')
    this.#syncSize()
    this.#host.dataset.graph3dMode = 'canvas2d'
  }

  /** Measures the host container cell bounds so the canvas fills its cell and never overflows. */
  #measuredSize(): { readonly width: number; readonly height: number } {
    const cw = this.#host.clientWidth
    const ch = this.#host.clientHeight
    const w = cw > 0 ? cw : this.#params.width
    const h = ch > 0 ? ch : this.#params.height
    return { width: Math.max(1, w), height: Math.max(1, h) }
  }

  /** Synchronizes renderer/canvas backing resolution strictly with the measured container cell. */
  #syncSize(): void {
    this.#drawnSize = this.#measuredSize()
    const { width: w, height: h } = this.#drawnSize
    const dpr = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1))
    if (this.#renderer !== null && this.#camera !== null) {
      this.#renderer.setPixelRatio(dpr)
      this.#renderer.setSize(w, h, false)
      this.#camera.aspect = w / h
      this.#camera.updateProjectionMatrix()
    } else if (this.#ctx2d !== null) {
      this.#canvas.width = Math.round(w * dpr)
      this.#canvas.height = Math.round(h * dpr)
      this.#ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    if (this.#labelCanvas !== null) {
      this.#labelCanvas.width = Math.round(w * dpr)
      this.#labelCanvas.height = Math.round(h * dpr)
    }
  }

  /** Reusable pointer-down handler forwarding to `#handlePointerDown`. */
  readonly #onDown = (ev: PointerEvent): void => this.#handlePointerDown(ev)
  /** Reusable pointer-move handler forwarding to `#handlePointerMove`. */
  readonly #onMove = (ev: PointerEvent): void => this.#handlePointerMove(ev)
  /** Reusable pointer-up handler forwarding to `#handlePointerUp`. */
  readonly #onUp = (ev: PointerEvent): void => this.#handlePointerUp(ev)
  /** Reusable double-click handler forwarding to `#handleDblClick`. */
  readonly #onDblClick = (ev: MouseEvent): void => this.#handleDblClick(ev)
  /** Reusable wheel zoom handler forwarding to `#handleWheel`. */
  readonly #onWheel = (ev: WheelEvent): void => this.#handleWheel(ev)

  /** Attaches pointer orbit/pan/zoom/pick listeners with clean teardown. */
  #attachEvents(): void {
    this.#canvas.addEventListener('pointerdown', this.#onDown)
    this.#canvas.addEventListener('pointermove', this.#onMove)
    this.#canvas.addEventListener('pointerup', this.#onUp)
    this.#canvas.addEventListener('dblclick', this.#onDblClick)
    this.#canvas.addEventListener('wheel', this.#onWheel, { passive: false })
    this.#cleanups.push(
      () => this.#canvas.removeEventListener('pointerdown', this.#onDown),
      () => this.#canvas.removeEventListener('pointermove', this.#onMove),
      () => this.#canvas.removeEventListener('pointerup', this.#onUp),
      () => this.#canvas.removeEventListener('dblclick', this.#onDblClick),
      () => this.#canvas.removeEventListener('wheel', this.#onWheel)
    )
  }

  /** Begins orbit or pan drag interaction on pointer down and focuses the canvas for wheel zoom. */
  #handlePointerDown(ev: PointerEvent): void {
    this.#canvas.focus({ preventScroll: true })
    this.#drag = { x: ev.clientX, y: ev.clientY, moved: false, pan: ev.shiftKey || ev.button === 2 }
  }

  /** Updates orbit/pan camera or hover highlight + tooltip on pointer move. */
  #handlePointerMove(ev: PointerEvent): void {
    if (this.#drag !== null) {
      const dx = ev.clientX - this.#drag.x
      const dy = ev.clientY - this.#drag.y
      if (Math.abs(dx) + Math.abs(dy) > 2) this.#drag.moved = true
      this.#drag.x = ev.clientX
      this.#drag.y = ev.clientY
      if (this.#drag.pan) {
        this.#target[0] -= dx * 0.35
        this.#target[1] += dy * 0.35
        this.#goalTarget = [this.#target[0], this.#target[1], this.#target[2]]
      } else {
        this.#yaw += dx * 0.008
        this.#pitch = Math.max(-1.35, Math.min(1.35, this.#pitch + dy * 0.008))
      }
      this.#syncCamera()
      this.#renderOnce()
      return
    }
    const hit = this.#pickAt(ev.clientX, ev.clientY)
    const nextId = hit?.id ?? null
    if (nextId !== this.#hoveredId) {
      this.#hoveredId = nextId
      this.#params.onHover?.(detailOf(hit))
      this.#rebuildGeometry()
      this.#renderOnce()
    }
    this.#updateTooltip(hit)
  }

  /** Selects a clicked node and initiates fly-to when pointer did not drag. */
  #handlePointerUp(ev: PointerEvent): void {
    const wasDrag = this.#drag?.moved === true
    this.#drag = null
    if (wasDrag) return
    const hit = this.#pickAt(ev.clientX, ev.clientY)
    this.#selectedId = hit?.id
    if (hit !== undefined) this.#flyToNode(hit.id)
    this.#params.onSelect?.(detailOf(hit))
    this.#rebuildGeometry()
    this.#renderOnce()
  }

  /** Focuses neighborhood on double-clicked node and emits `onOpen` + `onSelect`. */
  #handleDblClick(ev: MouseEvent): void {
    const hit = this.#pickAt(ev.clientX, ev.clientY)
    if (hit === undefined) return
    this.#selectedId = hit.id
    this.#localFocusDepth = 1
    this.#visibility = computeGraph3dVisibility(
      this.#layout,
      this.#selectedId,
      this.#effectiveDepth(),
      this.#params.kindFilters,
      this.#params.searchQuery
    )
    this.#frameVisible(true)
    this.#params.onSelect?.(detailOf(hit))
    this.#params.onOpen?.(detailOf(hit))
    this.#rebuildGeometry()
    this.#renderOnce()
  }

  /**
   * Zooms camera distance on mouse wheel ONLY when the canvas is focused or Ctrl/Meta is held so
   * page scrolling is never hijacked.
   */
  #handleWheel(ev: WheelEvent): void {
    const active = typeof document !== 'undefined' ? document.activeElement : null
    const focused = active === this.#canvas || active === this.#host
    if (!focused && !ev.ctrlKey && !ev.metaKey) return
    ev.preventDefault()
    this.#dist = Math.max(45, Math.min(GRAPH3D_MAX_DIST, this.#dist + ev.deltaY * 0.25))
    this.#goalDist = this.#dist
    this.#syncCamera()
    this.#renderOnce()
  }

  /**
   * Picks the node under the pointer in O(V): the front one whose drawn disc covers the pointer,
   * otherwise the closest one within 16px so small nodes stay easy to hit.
   */
  #pickAt(clientX: number, clientY: number): IGraph3dLayoutNode | undefined {
    const rect = this.#canvas.getBoundingClientRect()
    const { width, height } = this.#measuredSize()
    const lx = clientX - rect.left
    const ly = clientY - rect.top
    let best: IGraph3dLayoutNode | undefined
    let bestDistSq = 16 * 16
    /** Depth of the front disc under the pointer; infinite while none covers it. */
    let coveredDepth = Infinity
    for (const node of this.#layout.nodes) {
      if (!this.#visibility.visibleNodeIds.has(node.id)) continue
      const p = projectPoint(
        node.x,
        node.y,
        node.z,
        this.#target[0],
        this.#target[1],
        this.#target[2],
        this.#yaw,
        this.#pitch,
        this.#dist,
        width,
        height
      )
      if (p.scale <= 0) continue
      const dx = p.sx - lx
      const dy = p.sy - ly
      const d2 = dx * dx + dy * dy
      /** Drawn radius in pixels. */
      const radius = node.radius * p.scale
      if (d2 <= radius * radius) {
        if (p.depth < coveredDepth) {
          coveredDepth = p.depth
          best = node
        }
      } else if (coveredDepth === Infinity && d2 <= bestDistSq) {
        bestDistSq = d2
        best = node
      }
    }
    return best
  }

  /** Updates the floating hover tooltip over the hovered node. */
  #updateTooltip(node: IGraph3dLayoutNode | undefined): void {
    if (node === undefined) {
      this.#tooltip.style.display = 'none'
      return
    }
    const { width, height } = this.#measuredSize()
    const p = projectPoint(
      node.x,
      node.y,
      node.z,
      this.#target[0],
      this.#target[1],
      this.#target[2],
      this.#yaw,
      this.#pitch,
      this.#dist,
      width,
      height
    )
    this.#tooltip.textContent = `${node.label} (${node.kind})`
    this.#tooltip.style.display = 'block'
    this.#tooltip.style.left = `${Math.max(8, Math.min(width - 140, p.sx + 10))}px`
    this.#tooltip.style.top = `${Math.max(8, Math.min(height - 28, p.sy - 12))}px`
  }

  /** Initiates smooth fly-to camera transition (or instant jump under reduced motion). */
  #flyToNode(nodeId: string): void {
    const idx = this.#layout.indexById.get(nodeId)
    if (idx === undefined) return
    const node = this.#layout.nodes[idx]
    this.#flyTo([node.x, node.y, node.z], 115, true)
  }

  /**
   * Frames the visible nodes: looks at the selection when a local graph is shown (otherwise at the
   * middle of what shows) and backs off until every visible node fits the view.
   */
  #frameVisible(animate: boolean): void {
    /** Size of the cell the map fills. */
    const size = this.#measuredSize()
    /** Frame for the current visibility and view size, using the camera's vertical field. */
    const frame = fitGraph3dFrame(
      this.#layout,
      this.#visibility.visibleNodeIds,
      this.#effectiveDepth() !== undefined ? this.#selectedId : undefined,
      GRAPH3D_FOV_DEG,
      size.width / size.height,
      this.#yaw,
      this.#pitch
    )
    this.#flyTo(frame.target, frame.dist, animate)
  }

  /**
   * Moves the camera to look at `target` from `dist`: smoothly through the shared scheduler, or at
   * once when `animate` is false or the user prefers reduced motion.
   */
  #flyTo(target: [number, number, number], dist: number, animate: boolean): void {
    this.#goalTarget = [target[0], target[1], target[2]]
    this.#goalDist = dist
    if (!animate || prefersReducedMotion()) {
      this.#stopAnimation()
      this.#target = [target[0], target[1], target[2]]
      this.#dist = dist
      this.#syncCamera()
      return
    }
    this.#host.dataset.graph3dAnimating = 'true'
    if (this.#unsubFrame === undefined) {
      this.#lastFlyTime = undefined
      this.#unsubFrame = frames.subscribeVisible(this.#host, (time) => this.#tickFlyTo(time))
    }
  }

  /**
   * Moves camera target and distance toward the goal by the share due for the time since the
   * previous step (one 60 Hz frame for the first step), and stops on arrival.
   */
  #tickFlyTo(time: number): void {
    /** Share of the remaining way covered in this step. */
    const k = flyShare(this.#lastFlyTime === undefined ? FLY_FRAME_MS : time - this.#lastFlyTime)
    this.#lastFlyTime = time
    this.#target[0] += (this.#goalTarget[0] - this.#target[0]) * k
    this.#target[1] += (this.#goalTarget[1] - this.#target[1]) * k
    this.#target[2] += (this.#goalTarget[2] - this.#target[2]) * k
    this.#dist += (this.#goalDist - this.#dist) * k
    this.#syncCamera()
    this.#renderOnce()
    const err =
      Math.abs(this.#goalTarget[0] - this.#target[0]) +
      Math.abs(this.#goalTarget[1] - this.#target[1]) +
      Math.abs(this.#goalTarget[2] - this.#target[2]) +
      Math.abs(this.#goalDist - this.#dist)
    if (err < 0.25) {
      this.#target = [this.#goalTarget[0], this.#goalTarget[1], this.#goalTarget[2]]
      this.#dist = this.#goalDist
      this.#stopAnimation()
      this.#renderOnce()
    }
  }

  /** Halts active fly-to frame subscription. */
  #stopAnimation(): void {
    this.#unsubFrame?.()
    this.#unsubFrame = undefined
    this.#host.dataset.graph3dAnimating = 'false'
  }

  /** Positions the Three.js camera from spherical `(yaw, pitch, dist)` around `#target`. */
  #syncCamera(): void {
    if (this.#camera === null) return
    const cx = this.#target[0] + Math.sin(this.#yaw) * Math.cos(this.#pitch) * this.#dist
    const cy = this.#target[1] + Math.sin(this.#pitch) * this.#dist
    const cz = this.#target[2] + Math.cos(this.#yaw) * Math.cos(this.#pitch) * this.#dist
    this.#camera.position.set(cx, cy, cz)
    this.#camera.lookAt(this.#target[0], this.#target[1], this.#target[2])
  }

  /** Computes the highlighted node set (hover/selection + direct neighbours + active trails). */
  #activeHighlightSet(): Set<string> {
    const hi = new Set<string>()
    const focal = this.#hoveredId ?? this.#selectedId
    if (focal !== undefined) {
      hi.add(focal)
      for (const n of this.#layout.neighbors.get(focal) ?? []) hi.add(n)
    }
    for (const id of this.#params.agentTrail ?? []) hi.add(id)
    for (const id of this.#params.humanFocus ?? []) hi.add(id)
    return hi
  }

  /** Releases existing Three.js instanced mesh & line segment GPU buffers. */
  #disposeSceneObjects(): void {
    if (this.#scene === null) return
    if (this.#instancedMesh !== null) {
      this.#scene.remove(this.#instancedMesh)
      this.#instancedMesh.geometry.dispose()
      ;(this.#instancedMesh.material as THREE.Material).dispose()
      this.#instancedMesh = null
    }
    if (this.#lineSegments !== null) {
      this.#scene.remove(this.#lineSegments)
      this.#lineSegments.geometry.dispose()
      ;(this.#lineSegments.material as THREE.Material).dispose()
      this.#lineSegments = null
    }
    if (this.#arrowMesh !== null) {
      this.#scene.remove(this.#arrowMesh)
      this.#arrowMesh.geometry.dispose()
      ;(this.#arrowMesh.material as THREE.Material).dispose()
      this.#arrowMesh = null
    }
  }

  /** Rebuilds Three.js `InstancedMesh` and `LineSegments` for the visible graph in O(V + E). */
  #rebuildGeometry(): void {
    if (this.#scene === null) return
    this.#disposeSceneObjects()
    if (this.#scene.fog instanceof THREE.FogExp2) {
      this.#scene.fog.color.setRGB(this.#palette.bg[0], this.#palette.bg[1], this.#palette.bg[2])
    }
    if (this.#referenceGroup !== null) {
      this.#scene.remove(this.#referenceGroup)
      this.#referenceGroup = buildGroundReferenceGroup(this.#palette)
      this.#scene.add(this.#referenceGroup)
    }
    const visibleNodes: IGraph3dLayoutNode[] = []
    for (const node of this.#layout.nodes) {
      if (this.#visibility.visibleNodeIds.has(node.id)) visibleNodes.push(node)
    }
    const hi = this.#activeHighlightSet()
    const hasHi = hi.size > 0
    if (visibleNodes.length > 0) {
      const geo = new THREE.SphereGeometry(1, 16, 12)
      const mat = new THREE.MeshPhongMaterial({
        color: 0xffffff,
        shininess: 48,
        specular: new THREE.Color(0x99aacc)
      })
      const mesh = new THREE.InstancedMesh(geo, mat, visibleNodes.length)
      const dummy = new THREE.Object3D()
      const color = new THREE.Color()
      for (let i = 0; i < visibleNodes.length; i += 1) {
        const n = visibleNodes[i]
        const isHi = hi.has(n.id)
        const r = isHi ? n.radius * 1.35 : n.radius
        dummy.position.set(n.x, n.y, n.z)
        dummy.scale.set(r, r, r)
        dummy.updateMatrix()
        mesh.setMatrixAt(i, dummy.matrix)
        const c = colorTupleForNode(n, this.#palette, isHi, hasHi && !isHi)
        color.setRGB(c[0], c[1], c[2])
        mesh.setColorAt(i, color)
      }
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor !== null) mesh.instanceColor.needsUpdate = true
      this.#scene.add(mesh)
      this.#instancedMesh = mesh
    }
    const edges = this.#visibility.visibleEdges
    const focalId = this.#hoveredId ?? this.#selectedId
    const directedEdges: Array<{ readonly a: IGraph3dLayoutNode; readonly b: IGraph3dLayoutNode }> =
      []
    if (edges.length > 0) {
      const positions = new Float32Array(edges.length * 6)
      const colors = new Float32Array(edges.length * 6)
      for (let i = 0; i < edges.length; i += 1) {
        const e = edges[i]
        const a = this.#layout.nodes[e.fromIndex]
        const b = this.#layout.nodes[e.toIndex]
        const off = i * 6
        positions[off] = a.x
        positions[off + 1] = a.y
        positions[off + 2] = a.z
        positions[off + 3] = b.x
        positions[off + 4] = b.y
        positions[off + 5] = b.z
        const isIncident = focalId !== undefined && (e.fromId === focalId || e.toId === focalId)
        const isHi = isIncident || (hi.has(e.fromId) && hi.has(e.toId))
        if (isIncident) directedEdges.push({ a, b })
        const c = isHi ? this.#palette.accent : this.#palette.line
        colors[off] = c[0]
        colors[off + 1] = c[1]
        colors[off + 2] = c[2]
        colors[off + 3] = c[0]
        colors[off + 4] = c[1]
        colors[off + 5] = c[2]
      }
      const lineGeo = new THREE.BufferGeometry()
      lineGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
      lineGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3))
      const lineMat = new THREE.LineBasicMaterial({
        vertexColors: true,
        transparent: true,
        opacity: hasHi ? 0.8 : 0.9
      })
      const lines = new THREE.LineSegments(lineGeo, lineMat)
      this.#scene.add(lines)
      this.#lineSegments = lines
    }
    if (directedEdges.length > 0) {
      const coneGeo = new THREE.ConeGeometry(0.95, 2.8, 8)
      const coneMat = new THREE.MeshBasicMaterial({
        color: new THREE.Color(
          this.#palette.accent[0],
          this.#palette.accent[1],
          this.#palette.accent[2]
        )
      })
      const arrows = new THREE.InstancedMesh(coneGeo, coneMat, directedEdges.length)
      const dummy = new THREE.Object3D()
      const dir = new THREE.Vector3()
      const up = new THREE.Vector3(0, 1, 0)
      const quat = new THREE.Quaternion()
      for (let i = 0; i < directedEdges.length; i += 1) {
        const { a, b } = directedEdges[i]
        dir.set(b.x - a.x, b.y - a.y, b.z - a.z)
        const len = dir.length()
        if (len > 0.001) {
          dir.divideScalar(len)
          const t = Math.max(0.5, 1 - (b.radius + 2.2) / len)
          dummy.position.set(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t, a.z + (b.z - a.z) * t)
          quat.setFromUnitVectors(up, dir)
          dummy.quaternion.copy(quat)
          dummy.scale.set(1, 1, 1)
          dummy.updateMatrix()
          arrows.setMatrixAt(i, dummy.matrix)
        }
      }
      arrows.instanceMatrix.needsUpdate = true
      this.#scene.add(arrows)
      this.#arrowMesh = arrows
    }
  }

  /** Renders one frame via Three.js WebGL2 or Canvas2D fallback and updates diagnostic attributes. */
  #renderOnce(): void {
    if (this.#renderer !== null && this.#scene !== null && this.#camera !== null) {
      this.#renderer.render(this.#scene, this.#camera)
    } else if (this.#ctx2d !== null) {
      this.#render2dFallback(this.#ctx2d)
    }
    this.#renderLabels()
    this.#renderMinimap()
    this.#host.dataset.graph3dTotalNodes = String(this.#layout.nodes.length)
    this.#host.dataset.graph3dVisibleNodes = String(this.#visibility.visibleNodeIds.size)
    this.#host.dataset.graph3dVisibleEdges = String(this.#visibility.visibleEdges.length)
    this.#host.dataset.graph3dSelected = this.#selectedId ?? ''
    this.#host.dataset.graph3dHovered = this.#hoveredId ?? ''
    this.#host.dataset.graph3dDist = String(Math.round(this.#dist))
    this.#host.dataset.graphicsTokenAccent = this.#palette.accentCss
    this.#host.dataset.graphicsTokenBg = this.#palette.bgCss
  }

  /** Renders collision-avoided labels for hovered, selected, and top-degree visible nodes. */
  #renderLabels(): void {
    if (this.#labelCanvas === null) return
    const ctx = this.#labelCanvas.getContext('2d')
    if (ctx === null) return
    const { width: w, height: h } = this.#measuredSize()
    const dpr = Math.min(2, Math.max(1, globalThis.devicePixelRatio || 1))
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, w, h)

    const priority: IGraph3dLayoutNode[] = []
    const excluded = new Set<string>()
    if (this.#hoveredId !== null) {
      const idx = this.#layout.indexById.get(this.#hoveredId)
      if (idx !== undefined && this.#visibility.visibleNodeIds.has(this.#hoveredId)) {
        priority.push(this.#layout.nodes[idx])
        excluded.add(this.#hoveredId)
      }
    }
    if (this.#selectedId !== undefined && !excluded.has(this.#selectedId)) {
      const idx = this.#layout.indexById.get(this.#selectedId)
      if (idx !== undefined && this.#visibility.visibleNodeIds.has(this.#selectedId)) {
        priority.push(this.#layout.nodes[idx])
        excluded.add(this.#selectedId)
      }
    }
    const topNodes = selectTopDegreeNodes(
      this.#layout.nodes,
      this.#visibility.visibleNodeIds,
      excluded,
      MAX_TOP_DEGREE_LABELS
    )
    for (const n of topNodes) priority.push(n)

    const placed: ILabelBox[] = []
    ctx.font = '11px system-ui, -apple-system, sans-serif'
    ctx.textBaseline = 'middle'
    for (const node of priority) {
      const p = projectPoint(
        node.x,
        node.y,
        node.z,
        this.#target[0],
        this.#target[1],
        this.#target[2],
        this.#yaw,
        this.#pitch,
        this.#dist,
        w,
        h
      )
      if (p.scale <= 0 || p.sx < 8 || p.sx > w - 20 || p.sy < 12 || p.sy > h - 36) continue
      const text = node.label.length > 24 ? `${node.label.slice(0, 22)}…` : node.label
      const textW = Math.min(160, text.length * 6.5 + 10)
      const lx = graph3dLabelLeft(p.sx, textW, w)
      const ly = p.sy - 8
      const box: ILabelBox = { x1: lx, y1: ly - 8, x2: lx + textW, y2: ly + 8 }
      if (overlapsAnyBox(box, placed)) continue
      placed.push(box)
      const isFocal = node.id === this.#hoveredId || node.id === this.#selectedId
      ctx.fillStyle = rgbaCss(this.#palette.bg, isFocal ? 0.88 : 0.68)
      ctx.fillRect(box.x1 - 2, box.y1, textW + 4, 16)
      ctx.fillStyle = rgbaCss(
        isFocal ? this.#palette.accent : this.#palette.text,
        isFocal ? 1 : 0.85
      )
      ctx.fillText(text, lx + 2, ly)
    }
    this.#host.dataset.graph3dLabels = String(placed.length)
  }

  /** Renders a compact top-down `(x, z)` minimap of visible nodes and selection. */
  #renderMinimap(): void {
    if (this.#minimapCanvas === null) return
    const ctx = this.#minimapCanvas.getContext('2d')
    if (ctx === null) return
    const mw = this.#minimapCanvas.width
    const mh = this.#minimapCanvas.height
    ctx.clearRect(0, 0, mw, mh)
    let maxExtent = 60
    for (const node of this.#layout.nodes) {
      if (!this.#visibility.visibleNodeIds.has(node.id)) continue
      const m = Math.max(Math.abs(node.x), Math.abs(node.z))
      if (m > maxExtent) maxExtent = m
    }
    const scale = (Math.min(mw, mh) * 0.42) / maxExtent
    const cx = mw * 0.5
    const cy = mh * 0.5
    for (const node of this.#layout.nodes) {
      if (!this.#visibility.visibleNodeIds.has(node.id)) continue
      const mx = cx + node.x * scale
      const my = cy + node.z * scale
      const isSel = node.id === this.#selectedId || node.id === this.#hoveredId
      ctx.fillStyle = rgbaCss(
        isSel ? this.#palette.accent : colorTupleForNode(node, this.#palette, false, false),
        isSel ? 1 : 0.72
      )
      ctx.beginPath()
      ctx.arc(mx, my, isSel ? 2.6 : 1.4, 0, Math.PI * 2)
      ctx.fill()
    }
    const tx = cx + this.#target[0] * scale
    const tz = cy + this.#target[2] * scale
    ctx.strokeStyle = rgbaCss(this.#palette.accent, 0.85)
    ctx.lineWidth = 1
    ctx.strokeRect(tx - 6, tz - 4, 12, 8)
  }

  /** Perspective Canvas2D fallback rendering identical nodes, edges, and highlights. */
  #render2dFallback(ctx: CanvasRenderingContext2D): void {
    const { width: w, height: h } = this.#measuredSize()
    ctx.clearRect(0, 0, w, h)
    const hi = this.#activeHighlightSet()
    const hasHi = hi.size > 0
    ctx.lineWidth = 1
    for (const edge of this.#visibility.visibleEdges) {
      const a = this.#layout.nodes[edge.fromIndex]
      const b = this.#layout.nodes[edge.toIndex]
      const pa = projectPoint(
        a.x,
        a.y,
        a.z,
        this.#target[0],
        this.#target[1],
        this.#target[2],
        this.#yaw,
        this.#pitch,
        this.#dist,
        w,
        h
      )
      const pb = projectPoint(
        b.x,
        b.y,
        b.z,
        this.#target[0],
        this.#target[1],
        this.#target[2],
        this.#yaw,
        this.#pitch,
        this.#dist,
        w,
        h
      )
      if (pa.scale <= 0 || pb.scale <= 0) continue
      const isHi = hi.has(edge.fromId) && hi.has(edge.toId)
      ctx.strokeStyle = rgbaCss(
        isHi ? this.#palette.accent : this.#palette.lineSoft,
        isHi ? 0.9 : 0.45
      )
      ctx.beginPath()
      ctx.moveTo(pa.sx, pa.sy)
      ctx.lineTo(pb.sx, pb.sy)
      ctx.stroke()
    }
    for (const node of this.#layout.nodes) {
      if (!this.#visibility.visibleNodeIds.has(node.id)) continue
      const p = projectPoint(
        node.x,
        node.y,
        node.z,
        this.#target[0],
        this.#target[1],
        this.#target[2],
        this.#yaw,
        this.#pitch,
        this.#dist,
        w,
        h
      )
      if (p.scale <= 0) continue
      const isHi = hi.has(node.id)
      const r = Math.max(2, node.radius * p.scale * (isHi ? 1.35 : 1))
      ctx.fillStyle = rgbaCss(colorTupleForNode(node, this.#palette, isHi, hasHi && !isHi), 1)
      ctx.beginPath()
      ctx.arc(p.sx, p.sy, r, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

/** Mounts a `GraphMap3dController` inside a React effect and stores it on `controllerRef`. */
export function mountGraphMap3dController(
  host: HTMLElement | null,
  canvas: HTMLCanvasElement | null,
  tooltip: HTMLElement | null,
  params: IGraph3dControllerParams,
  controllerRef: { current: GraphMap3dController | null },
  labelCanvas: HTMLCanvasElement | null = null,
  minimapCanvas: HTMLCanvasElement | null = null
): (() => void) | undefined {
  if (host === null || canvas === null || tooltip === null) return undefined
  const controller = new GraphMap3dController(
    host,
    canvas,
    tooltip,
    params,
    labelCanvas,
    minimapCanvas
  )
  controllerRef.current = controller
  return controller.start()
}
