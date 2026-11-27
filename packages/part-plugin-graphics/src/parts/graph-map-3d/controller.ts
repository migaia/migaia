/**
 * Imperative 3D metadata graph controller (`GraphMap3dController`) using `three@0.187.0`
 * `InstancedMesh` + `LineSegments` with automatic perspective Canvas2D fallback, smooth orbit / pan
 * / zoom / fly-to, Obsidian-like hover & neighbour highlighting, and live CSS token reactivity.
 */
import * as THREE from 'three'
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

/** Projects a 3D world point onto 2D CSS canvas coordinates using spherical orbit camera state. */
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
  const dx = px - tx
  const dy = py - ty
  const dz = pz - tz
  const cosY = Math.cos(-yaw)
  const sinY = Math.sin(-yaw)
  const rx = dx * cosY - dz * sinY
  const rz0 = dx * sinY + dz * cosY
  const cosP = Math.cos(-pitch)
  const sinP = Math.sin(-pitch)
  const ry = dy * cosP - rz0 * sinP
  const rz = dy * sinP + rz0 * cosP
  const camZ = dist - rz
  const fov = Math.min(width, height) * 0.95
  const scale = camZ > 8 ? fov / camZ : 0
  return { sx: width * 0.5 + rx * scale, sy: height * 0.5 - ry * scale, depth: camZ, scale }
}

/** Returns token RGB tuple for a node kind based on its semantic shell. */
function colorTupleForNode(
  node: IGraph3dLayoutNode,
  palette: IMaterialTokenPalette,
  highlighted: boolean,
  dimmed: boolean
): IRgbaTuple {
  if (highlighted) return palette.accent
  const base =
    node.shell === 0
      ? palette.accent
      : node.shell === 1
        ? palette.text
        : node.shell === 2
          ? palette.indigo
          : palette.line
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

/** Three.js WebGL2 + Canvas2D fallback controller for `graphics:graph-map-3d`. */
export class GraphMap3dController {
  /** Wrapper element hosting focus, hover tooltip, and `data-graph3d-*` attributes. */
  readonly #host: HTMLElement
  /** Backing `<canvas>` rendered by Three.js WebGLRenderer or Canvas2D fallback. */
  readonly #canvas: HTMLCanvasElement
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
  /** Currently hovered node id. */
  #hoveredId: string | null = null
  /** Currently selected node id. */
  #selectedId: string | undefined
  /** Pointer drag state for orbit/pan gestures. */
  #drag: { x: number; y: number; moved: boolean; pan: boolean } | null = null
  /** Unsubscribe handle for shared `FrameScheduler` during fly-to animation. */
  #unsubFrame: (() => void) | undefined
  /** Event listener and observer cleanups. */
  readonly #cleanups: (() => void)[] = []
  /** Whether the controller has been disposed. */
  #disposed = false

  constructor(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    tooltip: HTMLElement,
    params: IGraph3dControllerParams
  ) {
    this.#host = host
    this.#canvas = canvas
    this.#tooltip = tooltip
    this.#params = params
    this.#selectedId = params.selection
    this.#palette = resolveTokenPalette(host)
    this.#layout = compute3dShellLayout(params.graph)
    this.#visibility = computeGraph3dVisibility(
      this.#layout,
      this.#selectedId,
      params.localGraphDepth,
      params.kindFilters,
      params.searchQuery
    )
  }

  /** Initializes Three.js (or Canvas2D fallback), listeners, and initial frame. */
  start(): () => void {
    this.#initRenderer()
    this.#attachEvents()
    this.#cleanups.push(
      subscribeThemeChange(() => {
        this.#palette = resolveTokenPalette(this.#host)
        this.#rebuildGeometry()
        this.#renderOnce()
      })
    )
    this.#rebuildGeometry()
    this.#syncCamera()
    this.#renderOnce()
    return () => this.dispose()
  }

  /** Updates props, recalculates layout/visibility, flies to new selection, and repaints. */
  update(next: IGraph3dControllerParams): void {
    if (this.#disposed) return
    const graphChanged = next.graph !== this.#params.graph
    const sizeChanged = next.width !== this.#params.width || next.height !== this.#params.height
    const prevSel = this.#selectedId
    this.#params = next
    if (next.selection !== undefined) this.#selectedId = next.selection
    if (graphChanged) this.#layout = compute3dShellLayout(next.graph)
    this.#visibility = computeGraph3dVisibility(
      this.#layout,
      this.#selectedId,
      next.localGraphDepth,
      next.kindFilters,
      next.searchQuery
    )
    if (sizeChanged) this.#syncSize()
    if (this.#selectedId !== prevSel && this.#selectedId !== undefined) {
      this.#flyToNode(this.#selectedId)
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
          45,
          Math.max(1, this.#params.width) / Math.max(1, this.#params.height),
          1,
          2000
        )
        const ambient = new THREE.AmbientLight(0xffffff, 0.9)
        const dir = new THREE.DirectionalLight(0xffffff, 0.45)
        dir.position.set(100, 140, 120)
        scene.add(ambient, dir)
        this.#renderer = renderer
        this.#scene = scene
        this.#camera = camera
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

  /** Synchronizes renderer/canvas backing resolution with CSS dimensions. */
  #syncSize(): void {
    const w = Math.max(1, this.#params.width)
    const h = Math.max(1, this.#params.height)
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

  /** Begins orbit or pan drag interaction on pointer down. */
  #handlePointerDown(ev: PointerEvent): void {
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

  /** Opens a double-clicked node via `onOpen`. */
  #handleDblClick(ev: MouseEvent): void {
    const hit = this.#pickAt(ev.clientX, ev.clientY)
    if (hit !== undefined) this.#params.onOpen?.(detailOf(hit))
  }

  /** Zooms camera distance smoothly on mouse wheel. */
  #handleWheel(ev: WheelEvent): void {
    ev.preventDefault()
    this.#dist = Math.max(45, Math.min(520, this.#dist + ev.deltaY * 0.25))
    this.#goalDist = this.#dist
    this.#syncCamera()
    this.#renderOnce()
  }

  /** Picks the nearest visible projected node within 16px in O(V). */
  #pickAt(clientX: number, clientY: number): IGraph3dLayoutNode | undefined {
    const rect = this.#canvas.getBoundingClientRect()
    const lx = clientX - rect.left
    const ly = clientY - rect.top
    let best: IGraph3dLayoutNode | undefined
    let bestDistSq = 16 * 16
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
        this.#params.width,
        this.#params.height
      )
      if (p.scale <= 0) continue
      const dx = p.sx - lx
      const dy = p.sy - ly
      const d2 = dx * dx + dy * dy
      if (d2 <= bestDistSq) {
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
      this.#params.width,
      this.#params.height
    )
    this.#tooltip.textContent = `${node.label} (${node.kind})`
    this.#tooltip.style.display = 'block'
    this.#tooltip.style.left = `${Math.max(8, Math.min(this.#params.width - 140, p.sx + 10))}px`
    this.#tooltip.style.top = `${Math.max(8, Math.min(this.#params.height - 28, p.sy - 12))}px`
  }

  /** Initiates smooth fly-to camera transition (or instant jump under reduced motion). */
  #flyToNode(nodeId: string): void {
    const idx = this.#layout.indexById.get(nodeId)
    if (idx === undefined) return
    const node = this.#layout.nodes[idx]
    this.#goalTarget = [node.x, node.y, node.z]
    this.#goalDist = 115
    if (prefersReducedMotion()) {
      this.#target = [node.x, node.y, node.z]
      this.#dist = 115
      this.#syncCamera()
      this.#host.dataset.graph3dAnimating = 'false'
      return
    }
    this.#host.dataset.graph3dAnimating = 'true'
    if (this.#unsubFrame === undefined) {
      this.#unsubFrame = frames.subscribeVisible(this.#host, () => this.#tickFlyTo())
    }
  }

  /** Interpolates camera target & distance during fly-to and stops automatically on arrival. */
  #tickFlyTo(): void {
    const k = 0.16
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
  }

  /** Rebuilds Three.js `InstancedMesh` and `LineSegments` for the visible graph in O(V + E). */
  #rebuildGeometry(): void {
    if (this.#scene === null) return
    this.#disposeSceneObjects()
    const visibleNodes: IGraph3dLayoutNode[] = []
    for (const node of this.#layout.nodes) {
      if (this.#visibility.visibleNodeIds.has(node.id)) visibleNodes.push(node)
    }
    const hi = this.#activeHighlightSet()
    const hasHi = hi.size > 0
    if (visibleNodes.length > 0) {
      const geo = new THREE.SphereGeometry(1, 14, 12)
      const mat = new THREE.MeshBasicMaterial({ color: 0xffffff })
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
        const isHi = hi.has(e.fromId) && hi.has(e.toId)
        const c = isHi ? this.#palette.accent : this.#palette.lineSoft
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
        opacity: 0.75
      })
      const lines = new THREE.LineSegments(lineGeo, lineMat)
      this.#scene.add(lines)
      this.#lineSegments = lines
    }
  }

  /** Renders one frame via Three.js WebGL2 or Canvas2D fallback and updates diagnostic attributes. */
  #renderOnce(): void {
    if (this.#renderer !== null && this.#scene !== null && this.#camera !== null) {
      this.#renderer.render(this.#scene, this.#camera)
    } else if (this.#ctx2d !== null) {
      this.#render2dFallback(this.#ctx2d)
    }
    this.#host.dataset.graph3dTotalNodes = String(this.#layout.nodes.length)
    this.#host.dataset.graph3dVisibleNodes = String(this.#visibility.visibleNodeIds.size)
    this.#host.dataset.graph3dVisibleEdges = String(this.#visibility.visibleEdges.length)
    this.#host.dataset.graph3dSelected = this.#selectedId ?? ''
    this.#host.dataset.graph3dHovered = this.#hoveredId ?? ''
    this.#host.dataset.graphicsTokenAccent = this.#palette.accentCss
    this.#host.dataset.graphicsTokenBg = this.#palette.bgCss
  }

  /** Perspective Canvas2D fallback rendering identical nodes, edges, and highlights. */
  #render2dFallback(ctx: CanvasRenderingContext2D): void {
    const w = this.#params.width
    const h = this.#params.height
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
      const r = Math.max(2, node.radius * p.scale * 0.45 * (isHi ? 1.35 : 1))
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
  controllerRef: { current: GraphMap3dController | null }
): (() => void) | undefined {
  if (host === null || canvas === null || tooltip === null) return undefined
  const controller = new GraphMap3dController(host, canvas, tooltip, params)
  controllerRef.current = controller
  return controller.start()
}
