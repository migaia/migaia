/**
 * Lazy Three.js 3D scene controller (`ThreeSceneController`) for `graphics:three-scene`.
 * Dynamically imports `three` only when mounted, renders a rotating 3D mesh on the shared
 * `FrameScheduler`, falls back gracefully to a 2D projected wireframe cube if WebGL is unavailable,
 * and exposes `data-three-ready="true"` and `data-three-rotation`.
 */
import type * as THREE from 'three'
import { reportGraphicsError } from '../../error-code.ts'
import { frames, prefersReducedMotion } from '../../scheduler.ts'

/** Dynamically imported `three` ES module namespace. */
type IThreeModule = typeof THREE

/** Supported built-in 3D primitive mesh kinds. */
export type IThreeMeshKind = 'cube' | 'icosahedron' | 'torus'

/** Reactive configuration forwarded to `ThreeSceneController`. */
export type IThreeSceneParams = {
  readonly speed: number
  readonly color: string
  readonly mesh: IThreeMeshKind
  readonly width?: number
  readonly height: number
  readonly animate: boolean
}

/** Unit cube vertices (compile-time fixed 8 vertices) for the 2D wireframe fallback. */
const CUBE_VERTS: readonly (readonly [number, number, number])[] = [
  [-1, -1, -1],
  [1, -1, -1],
  [1, 1, -1],
  [-1, 1, -1],
  [-1, -1, 1],
  [1, -1, 1],
  [1, 1, 1],
  [-1, 1, 1]
]

/** Unit cube edge index pairs (compile-time fixed 12 edges) for the 2D wireframe fallback. */
const CUBE_EDGES: readonly (readonly [number, number])[] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 0],
  [4, 5],
  [5, 6],
  [6, 7],
  [7, 4],
  [0, 4],
  [1, 5],
  [2, 6],
  [3, 7]
]

/** Builds the Three.js geometry matching `kind`. */
function createGeometry(three: IThreeModule, kind: IThreeMeshKind): THREE.BufferGeometry {
  if (kind === 'icosahedron') return new three.IcosahedronGeometry(1.05, 0)
  if (kind === 'torus') return new three.TorusKnotGeometry(0.75, 0.24)
  return new three.BoxGeometry(1.4, 1.4, 1.4)
}

/** Projects and strokes a rotating 3D wireframe cube onto a 2D canvas when WebGL is unavailable. */
function drawWireframeFallback(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  angle: number,
  color: string
): void {
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#0f172a'
  ctx.fillRect(0, 0, w, h)
  /** Cosine of Y-axis rotation angle. */
  const cy = Math.cos(angle)
  /** Sine of Y-axis rotation angle. */
  const sy = Math.sin(angle)
  /** Cosine of X-axis tilt angle. */
  const cx = Math.cos(angle * 0.65)
  /** Sine of X-axis tilt angle. */
  const sx = Math.sin(angle * 0.65)
  /** Projected 2D screen coordinates for the 8 fixed cube vertices. */
  const pts: [number, number][] = []
  /** Uniform screen scale derived from canvas bounds. */
  const scale = Math.min(w, h) * 0.26
  for (const [vx, vy, vz] of CUBE_VERTS) {
    /** Vertex rotated around Y axis. */
    const rx = vx * cy - vz * sy
    /** Depth after Y rotation. */
    const rz1 = vx * sy + vz * cy
    /** Vertex tilted around X axis. */
    const ry = vy * cx - rz1 * sx
    /** Final perspective depth. */
    const rz = vy * sx + rz1 * cx + 3.6
    /** Perspective projection factor. */
    const p = 2.4 / rz
    pts.push([w * 0.5 + rx * p * scale, h * 0.5 + ry * p * scale])
  }
  ctx.strokeStyle = color
  ctx.lineWidth = 2
  ctx.beginPath()
  for (const [a, b] of CUBE_EDGES) {
    ctx.moveTo(pts[a][0], pts[a][1])
    ctx.lineTo(pts[b][0], pts[b][1])
  }
  ctx.stroke()
}

/**
 * Owns one lazily loaded Three.js canvas scene synchronized to the shared `FrameScheduler`. Never
 * imported by `graphics:shader` or `graphics:scene`.
 */
export class ThreeSceneController {
  /** Wrapper element exposing `data-three-ready` and `data-three-rotation`. */
  readonly #host: HTMLDivElement
  /** Target canvas element. */
  readonly #canvas: HTMLCanvasElement
  /** Active reactive scene parameters. */
  #params: IThreeSceneParams
  /** Active Three.js WebGLRenderer, if WebGL initialized. */
  #renderer: THREE.WebGLRenderer | null = null
  /** Active Three.js Scene graph. */
  #scene: THREE.Scene | null = null
  /** Active Three.js PerspectiveCamera. */
  #camera: THREE.PerspectiveCamera | null = null
  /** Active Three.js rotating Mesh. */
  #mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null
  /** Active mesh geometry disposed on teardown. */
  #geometry: THREE.BufferGeometry | null = null
  /** Active mesh material disposed on teardown. */
  #material: THREE.MeshStandardMaterial | null = null
  /** Fallback 2D context used when WebGLRenderer cannot initialize. */
  #ctx2d: CanvasRenderingContext2D | null = null
  /** Last frame timestamp in milliseconds for delta-time rotation. */
  #lastTime = 0
  /** Accumulated Y-axis rotation in radians. */
  #rotation = 0
  /** Active `FrameScheduler` unsubscribe handle. */
  #unsubscribe: (() => void) | undefined
  /** True after disposal. */
  #disposed = false

  /** Creates a lazy Three.js controller bound to `host` and `canvas`. */
  constructor(host: HTMLDivElement, canvas: HTMLCanvasElement, params: IThreeSceneParams) {
    this.#host = host
    this.#canvas = canvas
    this.#params = params
  }

  /** Kicks off asynchronous `import('three')` and returns a synchronous cleanup callback. */
  start(): () => void {
    void this.#boot()
    return () => this.dispose()
  }

  /** Updates live speed/color parameters without recreating the WebGL renderer. */
  updateParams(next: IThreeSceneParams): void {
    this.#params = next
    this.#material?.color?.set(next.color)
  }

  /** Stops animation and disposes all Three.js GPU resources. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#geometry?.dispose()
    this.#material?.dispose()
    this.#renderer?.dispose()
    this.#geometry = null
    this.#material = null
    this.#mesh = null
    this.#scene = null
    this.#camera = null
    this.#renderer = null
    this.#ctx2d = null
  }

  /** Loads `three` lazily, initializes WebGL (or 2D fallback), marks ready, and starts ticking. */
  async #boot(): Promise<void> {
    /** Lazily imported `three` ES module. */
    let three: IThreeModule
    try {
      three = await import('three')
    } catch (error) {
      reportGraphicsError('THREE_LOAD_FAILED', 'Failed to lazily load Three.js', error)
      return
    }
    if (this.#disposed) return
    this.#initRenderer(three)
    this.#lastTime = performance.now()
    this.#host.dataset.threeReady = 'true'
    this.#canvas.dataset.threeReady = 'true'
    this.#renderFrame(this.#lastTime + 16)
    if (this.#params.animate && !prefersReducedMotion()) {
      this.#unsubscribe = frames.subscribe((now) => this.#renderFrame(now))
    }
  }

  /** Attempts to create a Three.js WebGLRenderer and scene; falls back to 2D wireframe on error. */
  #initRenderer(three: IThreeModule): void {
    /** Measured CSS width of the canvas element. */
    const cssW = Math.max(
      1,
      this.#params.width ?? (this.#canvas.getBoundingClientRect().width || 360)
    )
    /** Configured CSS height of the canvas element. */
    const cssH = Math.max(1, this.#params.height)
    try {
      /** WebGLRenderer bound directly to the mounted canvas. */
      const renderer = new three.WebGLRenderer({
        canvas: this.#canvas,
        antialias: true,
        alpha: true
      })
      renderer.setPixelRatio(Math.max(1, globalThis.devicePixelRatio || 1))
      renderer.setSize(cssW, cssH, false)
      /** Scene graph holding mesh and lights. */
      const scene = new three.Scene()
      /** Perspective camera positioned in front of origin. */
      const camera = new three.PerspectiveCamera(45, cssW / cssH, 0.1, 100)
      camera.position.set(0, 0, 4.2)
      /** Selected primitive geometry. */
      const geometry = createGeometry(three, this.#params.mesh)
      /** Physically-based standard material tinted with `color`. */
      const material = new three.MeshStandardMaterial({
        color: this.#params.color,
        roughness: 0.35,
        metalness: 0.25
      })
      /** Primary rotating 3D mesh. */
      const mesh = new three.Mesh(geometry, material)
      /** Soft ambient fill light. */
      const ambient = new three.AmbientLight(0xffffff, 0.7)
      /** Key directional light for shading contrast. */
      const keyLight = new three.DirectionalLight(0xffffff, 1.4)
      keyLight.position.set(3, 4, 5)
      scene.add(mesh)
      scene.add(ambient)
      scene.add(keyLight)
      this.#renderer = renderer
      this.#scene = scene
      this.#camera = camera
      this.#geometry = geometry
      this.#material = material
      this.#mesh = mesh
      this.#host.dataset.threeMode = 'webgl'
    } catch (error) {
      reportGraphicsError(
        'CONTEXT_UNAVAILABLE',
        'Three.js WebGL unavailable; using 2D fallback',
        error
      )
      this.#ctx2d = this.#canvas.getContext('2d')
      this.#host.dataset.threeMode = '2d-fallback'
    }
  }

  /** Advances mesh rotation by frame delta and renders one WebGL or 2D fallback frame. */
  #renderFrame(now: number): void {
    if (this.#disposed) return
    /** Frame delta clamped to [0.004, 0.1] seconds for smooth deterministic rotation. */
    const dt = Math.min(0.1, Math.max(0.004, (now - this.#lastTime) / 1000))
    this.#lastTime = now
    this.#rotation += dt * Math.max(0, this.#params.speed) * 1.1
    if (this.#renderer && this.#scene && this.#camera && this.#mesh) {
      this.#mesh.rotation.x = this.#rotation * 0.65
      this.#mesh.rotation.y = this.#rotation
      this.#renderer.render(this.#scene, this.#camera)
    } else if (this.#ctx2d) {
      /** Fallback canvas backing width. */
      const w = Math.max(
        1,
        Math.round(this.#params.width ?? (this.#canvas.getBoundingClientRect().width || 360))
      )
      /** Fallback canvas backing height. */
      const h = Math.max(1, Math.round(this.#params.height))
      if (this.#canvas.width !== w || this.#canvas.height !== h) {
        this.#canvas.width = w
        this.#canvas.height = h
      }
      drawWireframeFallback(this.#ctx2d, w, h, this.#rotation, this.#params.color)
    }
    /** Formatted rotation angle exposed for browser verification. */
    const rotText = this.#rotation.toFixed(3)
    this.#host.dataset.threeRotation = rotText
    this.#canvas.dataset.threeRotation = rotText
  }
}

/** Mounts a `ThreeSceneController` inside a React effect and stores it on `controllerRef`. */
export function mountThreeSceneController(
  host: HTMLDivElement | null,
  canvas: HTMLCanvasElement | null,
  params: IThreeSceneParams,
  controllerRef: { current: ThreeSceneController | null }
): (() => void) | undefined {
  if (!host || !canvas) return undefined
  /** Newly created lazy Three.js scene controller. */
  const controller = new ThreeSceneController(host, canvas, params)
  controllerRef.current = controller
  return controller.start()
}
