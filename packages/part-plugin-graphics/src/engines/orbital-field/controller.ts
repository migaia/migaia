/**
 * 3D astronomical orbital astrolabe and luminous comet-trail controller for
 * `graphics:orbital-field`. Renders via Three.js WebGL2 with a perspective Canvas2D fallback,
 * shared frame scheduler, reduced-motion static frame, and live CSS token reactivity.
 */
import * as THREE from 'three'
import {
  resolveTokenPalette,
  subscribeThemeChange,
  type IMaterialTokenPalette,
  type IRgbaTuple
} from '../../material-runtime.ts'
import { frames, prefersReducedMotion } from '../../scheduler.ts'

/** Configuration options for `OrbitalFieldController`. */
export type IOrbitalFieldOptions = {
  readonly starCount?: number
  readonly orbitCount?: number
  readonly speed?: number
  readonly parallax?: number
  readonly focusOffsetX?: number
  readonly focusOffsetY?: number
  readonly pointerX?: number
  readonly pointerY?: number
  readonly animate?: boolean
}

/** Descriptor for one 3D inclined celestial orbit and its travelling body. */
type IOrbitTrack = {
  readonly radiusX: number
  readonly radiusZ: number
  readonly tiltX: number
  readonly tiltZ: number
  readonly phase: number
  readonly angularSpeed: number
  readonly verticalWave: number
  readonly tone: 'accent' | 'indigo' | 'cyan' | 'aurora' | 'emerald'
  readonly trailLength: number
}

/** Runtime handle for one Three.js volumetric comet ribbon + glowing head. */
type IThreeTrailHandle = {
  readonly track: IOrbitTrack
  readonly positions: Float32Array
  readonly ribbon: THREE.Mesh
  readonly head: THREE.Points
  readonly headPositions: Float32Array
}

/** Base opacities for the 5 volumetric nebula glow planes in dark mode. */
const NEBULA_BASE_OPACITIES: readonly number[] = [0.28, 0.34, 0.24, 0.28, 0.14]

/** Returns true when the resolved `--bg` token represents a light theme canvas. */
function isLightBackground(bg: IRgbaTuple): boolean {
  return 0.2126 * bg[0] + 0.7152 * bg[1] + 0.0722 * bg[2] > 0.55
}

/** Vertex shader for depth-attenuated twinkling 3D stars. */
const STAR_VERT = `
attribute float aSize;
attribute float aPhase;
attribute vec3 aColor;
uniform float uTime;
uniform float uDpr;
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  float twinkle = 0.62 + 0.38 * sin(uTime * 1.4 + aPhase);
  vColor = aColor;
  vAlpha = twinkle;
  gl_PointSize = clamp(aSize * uDpr * (190.0 / max(12.0, -mv.z)), 1.0, 7.0);
  gl_Position = projectionMatrix * mv;
}
`

/** Fragment shader for soft circular starlight discs. */
const STAR_FRAG = `
varying vec3 vColor;
varying float vAlpha;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float core = exp(-r * r * 5.2);
  float halo = smoothstep(1.0, 0.0, r) * 0.35;
  gl_FragColor = vec4(vColor, (core + halo) * vAlpha);
}
`

/** Vertex shader for volumetric 3D nebula glow planes. */
const NEBULA_VERT = `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/** Fragment shader for soft organic 3D nebula cloud glow. */
const NEBULA_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
uniform float uTime;
varying vec2 vUv;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r = length(p);
  float breath = 0.92 + 0.08 * sin(uTime * 0.45 + p.x * 2.2 - p.y * 1.8);
  float glow = exp(-r * r * 2.8) * smoothstep(1.0, 0.15, r) * breath;
  gl_FragColor = vec4(uColor, glow * uOpacity);
}
`

/** Vertex shader for volumetric glowing 3D comet ribbon trails. */
const TRAIL_VERT = `
attribute float aFade;
attribute float aSide;
varying float vFade;
varying float vSide;
void main() {
  vFade = aFade;
  vSide = aSide;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}
`

/** Fragment shader for luminous tapered comet ribbons with bright core and soft glow edge. */
const TRAIL_FRAG = `
uniform vec3 uColor;
uniform float uOpacity;
varying float vFade;
varying float vSide;
void main() {
  float across = 1.0 - abs(vSide);
  float core = pow(max(0.0, across), 2.4);
  float halo = pow(max(0.0, across), 0.9) * 0.42;
  float along = pow(vFade, 1.65);
  vec3 col = mix(uColor, vec3(1.0), core * vFade * 0.45);
  gl_FragColor = vec4(col, (core + halo) * along * uOpacity);
}
`

/** Vertex shader for glowing orbital body heads. */
const HEAD_VERT = `
uniform float uDpr;
uniform float uSize;
void main() {
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  gl_PointSize = clamp(uSize * uDpr * (160.0 / max(15.0, -mv.z)), 6.0, 32.0);
  gl_Position = projectionMatrix * mv;
}
`

/** Fragment shader for soft radiant orbital body halos. */
const HEAD_FRAG = `
uniform vec3 uColor;
void main() {
  vec2 d = gl_PointCoord - vec2(0.5);
  float r = length(d) * 2.0;
  if (r > 1.0) discard;
  float core = exp(-r * r * 10.0);
  float ring = exp(-r * r * 2.6) * 0.55;
  vec3 col = mix(uColor, vec3(1.0), core * 0.65);
  gl_FragColor = vec4(col, clamp(core + ring, 0.0, 1.0));
}
`

/** Deterministic compile-time orbital track descriptors (11 full-viewport 3D trajectories). */
const ORBIT_TRACKS: readonly IOrbitTrack[] = [
  {
    radiusX: 34,
    radiusZ: 28,
    tiltX: 0.42,
    tiltZ: -0.24,
    phase: 0.4,
    angularSpeed: 0.34,
    verticalWave: 4.2,
    tone: 'accent',
    trailLength: 76
  },
  {
    radiusX: 52,
    radiusZ: 42,
    tiltX: -0.58,
    tiltZ: 0.36,
    phase: 2.3,
    angularSpeed: -0.26,
    verticalWave: 5.8,
    tone: 'indigo',
    trailLength: 76
  },
  {
    radiusX: 72,
    radiusZ: 56,
    tiltX: 0.84,
    tiltZ: 0.22,
    phase: 4.0,
    angularSpeed: 0.19,
    verticalWave: 7.4,
    tone: 'cyan',
    trailLength: 68
  },
  {
    radiusX: 90,
    radiusZ: 70,
    tiltX: -0.34,
    tiltZ: -0.46,
    phase: 1.1,
    angularSpeed: -0.15,
    verticalWave: 9.2,
    tone: 'aurora',
    trailLength: 68
  },
  {
    radiusX: 108,
    radiusZ: 82,
    tiltX: 0.54,
    tiltZ: -0.32,
    phase: 5.1,
    angularSpeed: 0.13,
    verticalWave: 11.0,
    tone: 'emerald',
    trailLength: 64
  },
  {
    radiusX: 126,
    radiusZ: 96,
    tiltX: -0.72,
    tiltZ: 0.44,
    phase: 3.2,
    angularSpeed: -0.11,
    verticalWave: 12.5,
    tone: 'indigo',
    trailLength: 64
  },
  {
    radiusX: 64,
    radiusZ: 52,
    tiltX: 1.12,
    tiltZ: -0.62,
    phase: 0.9,
    angularSpeed: -0.22,
    verticalWave: 6.0,
    tone: 'cyan',
    trailLength: 56
  },
  {
    radiusX: 84,
    radiusZ: 64,
    tiltX: -1.04,
    tiltZ: -0.18,
    phase: 4.8,
    angularSpeed: 0.17,
    verticalWave: 8.5,
    tone: 'aurora',
    trailLength: 56
  },
  {
    radiusX: 102,
    radiusZ: 78,
    tiltX: 0.22,
    tiltZ: 0.68,
    phase: 2.0,
    angularSpeed: -0.14,
    verticalWave: 9.8,
    tone: 'accent',
    trailLength: 60
  },
  {
    radiusX: 118,
    radiusZ: 88,
    tiltX: -0.26,
    tiltZ: -0.64,
    phase: 5.7,
    angularSpeed: 0.12,
    verticalWave: 10.4,
    tone: 'emerald',
    trailLength: 60
  },
  {
    radiusX: 138,
    radiusZ: 106,
    tiltX: 0.36,
    tiltZ: 0.28,
    phase: 3.6,
    angularSpeed: 0.09,
    verticalWave: 14.0,
    tone: 'cyan',
    trailLength: 56
  }
]

/** Computes a deterministic pseudo-random value in `[0, 1)`. */
function seededUnit(index: number, salt: number): number {
  const x = Math.sin(index * 127.1 + salt * 311.7) * 43758.5453123
  return x - Math.floor(x)
}

/** Converts an RGBA tuple to a Three.js `Color`. */
function tupleToThreeColor(rgba: IRgbaTuple): THREE.Color {
  return new THREE.Color(rgba[0], rgba[1], rgba[2])
}

/** Converts an RGBA tuple + alpha into a Canvas2D `rgba(...)` string. */
function tupleToCss(rgba: IRgbaTuple, alpha: number): string {
  const r = Math.round(rgba[0] * 255)
  const g = Math.round(rgba[1] * 255)
  const b = Math.round(rgba[2] * 255)
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`
}

/** Evaluates a 3D point along an inclined celestial trajectory at angle `theta`. */
function sampleOrbitPoint(track: IOrbitTrack, theta: number, out: [number, number, number]): void {
  const lx = Math.cos(theta) * track.radiusX
  const lz = Math.sin(theta) * track.radiusZ
  const ly = Math.sin(theta * 2 + track.phase) * track.verticalWave
  const cosX = Math.cos(track.tiltX)
  const sinX = Math.sin(track.tiltX)
  const y1 = ly * cosX - lz * sinX
  const z1 = ly * sinX + lz * cosX
  const cosZ = Math.cos(track.tiltZ)
  const sinZ = Math.sin(track.tiltZ)
  out[0] = lx * cosZ - y1 * sinZ
  out[1] = lx * sinZ + y1 * cosZ
  out[2] = z1
}

/** Resolves a track tone key to the active theme's 5-hue celestial RGB tuple. */
function resolveTrackTuple(palette: IMaterialTokenPalette, tone: IOrbitTrack['tone']): IRgbaTuple {
  const isDark = (palette.bg[0] + palette.bg[1] + palette.bg[2]) / 3 < 0.5
  if (tone === 'accent') return palette.accent
  if (tone === 'indigo') return palette.indigo
  if (tone === 'cyan') return isDark ? [0.3, 0.84, 0.92, 1] : [0.14, 0.56, 0.66, 1]
  if (tone === 'aurora') return isDark ? [0.92, 0.48, 0.7, 1] : [0.72, 0.3, 0.52, 1]
  return isDark ? [0.34, 0.84, 0.64, 1] : [0.16, 0.58, 0.44, 1]
}

/**
 * Owns the Three.js WebGL2 scene (or Canvas2D 3D perspective fallback) for
 * `graphics:orbital-field`.
 */
export class OrbitalFieldController {
  /** Target canvas element rendered into. */
  readonly #canvas: HTMLCanvasElement
  /** Current normalized options. */
  #options: Required<IOrbitalFieldOptions>
  /** Active resolved CSS token palette. */
  #palette: IMaterialTokenPalette
  /** Active rendering mode (`webgl2` or `canvas2d`). */
  #mode: 'webgl2' | 'canvas2d' = 'canvas2d'
  /** Elapsed animation time in seconds. */
  #time = 12.4
  /** Smoothed pointer X offset in `[-1, 1]`. */
  #pointerX = 0
  /** Smoothed pointer Y offset in `[-1, 1]`. */
  #pointerY = 0
  /** Target pointer X offset in `[-1, 1]`. */
  #targetPointerX = 0
  /** Target pointer Y offset in `[-1, 1]`. */
  #targetPointerY = 0
  /** Three.js WebGL renderer when WebGL2 is available. */
  #renderer: THREE.WebGLRenderer | null = null
  /** Three.js scene root. */
  #scene: THREE.Scene | null = null
  /** Three.js perspective camera. */
  #camera: THREE.PerspectiveCamera | null = null
  /** Three.js world group rotated slowly for subtle 3D depth. */
  #world: THREE.Group | null = null
  /** Three.js starfield shader material for uniform updates. */
  #starMat: THREE.ShaderMaterial | null = null
  /** Three.js nebula shader materials (`[accent, indigo]`). */
  #nebulaMats: THREE.ShaderMaterial[] = []
  /** Three.js orbital guide ring materials. */
  #ringMats: THREE.LineBasicMaterial[] = []
  /** Three.js comet trail handles updated each frame. */
  #trails: IThreeTrailHandle[] = []
  /** Reusable scratch coordinate tuple to avoid per-frame allocations. */
  readonly #scratch: [number, number, number] = [0, 0, 0]
  /** Disposer for shared frame scheduler subscription. */
  #unsubFrame: (() => void) | null = null
  /** Disposer for theme token mutation observer. */
  #unsubTheme: (() => void) | null = null
  /** Resize observer keeping viewport aspect crisp. */
  #resizeObs: ResizeObserver | null = null
  /** Pointer move listener handle for cleanup. */
  #onPointerMove: ((ev: PointerEvent) => void) | null = null
  /** Whether the controller has been disposed. */
  #disposed = false

  /** Creates and mounts the 3D orbital field controller on `canvas`. */
  constructor(canvas: HTMLCanvasElement, options: IOrbitalFieldOptions) {
    this.#canvas = canvas
    this.#options = {
      starCount: Math.max(200, Math.min(2400, Math.round(options.starCount ?? 1500))),
      orbitCount: Math.max(2, Math.min(ORBIT_TRACKS.length, Math.round(options.orbitCount ?? 11))),
      speed: options.speed ?? 1,
      parallax: options.parallax ?? 1,
      focusOffsetX: options.focusOffsetX ?? 0,
      focusOffsetY: options.focusOffsetY ?? 0,
      pointerX: options.pointerX ?? 0,
      pointerY: options.pointerY ?? 0,
      animate: options.animate ?? true
    }
    this.#targetPointerX = this.#options.pointerX
    this.#targetPointerY = this.#options.pointerY
    this.#palette = resolveTokenPalette(canvas)
    this.#initRenderer()
    this.#attachObservers()
    this.#renderFrame(0)
  }

  /** Updates runtime options without recreating the WebGL context. */
  updateOptions(options: IOrbitalFieldOptions): void {
    if (this.#disposed) return
    this.#options = {
      ...this.#options,
      speed: options.speed ?? this.#options.speed,
      parallax: options.parallax ?? this.#options.parallax,
      focusOffsetX: options.focusOffsetX ?? this.#options.focusOffsetX,
      focusOffsetY: options.focusOffsetY ?? this.#options.focusOffsetY,
      pointerX: options.pointerX ?? this.#options.pointerX,
      pointerY: options.pointerY ?? this.#options.pointerY,
      animate: options.animate ?? this.#options.animate
    }
    this.#targetPointerX = this.#options.pointerX
    this.#targetPointerY = this.#options.pointerY
    if (prefersReducedMotion() || !this.#options.animate) {
      this.#renderFrame(0)
    }
  }

  /** Disposes all GPU resources, observers, and scheduler subscriptions. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#unsubFrame?.()
    this.#unsubTheme?.()
    this.#resizeObs?.disconnect()
    if (this.#onPointerMove !== null && typeof globalThis.window !== 'undefined') {
      globalThis.window.removeEventListener('pointermove', this.#onPointerMove)
    }
    if (this.#scene !== null) {
      this.#scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh
        mesh.geometry?.dispose?.()
        if (Array.isArray(mesh.material)) {
          for (const mat of mesh.material) mat.dispose()
        } else {
          mesh.material?.dispose?.()
        }
      })
    }
    this.#renderer?.dispose()
    this.#renderer = null
    this.#scene = null
    this.#camera = null
    this.#world = null
    this.#trails = []
  }

  /** Initializes Three.js WebGL2 scene or falls back to Canvas2D perspective projection. */
  #initRenderer(): void {
    const gl = this.#canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: false,
      powerPreference: 'low-power'
    })
    if (gl === null) {
      this.#mode = 'canvas2d'
      this.#canvas.dataset['graphicsMode'] = 'canvas2d'
      this.#syncCanvasSize()
      return
    }
    try {
      const renderer = new THREE.WebGLRenderer({
        canvas: this.#canvas,
        context: gl,
        antialias: true,
        alpha: true,
        premultipliedAlpha: false
      })
      renderer.setClearColor(0x000000, 0)
      renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2))
      this.#renderer = renderer
      this.#mode = 'webgl2'
      this.#canvas.dataset['graphicsMode'] = 'webgl2'
      this.#buildScene()
      this.#syncCanvasSize()
    } catch {
      this.#mode = 'canvas2d'
      this.#canvas.dataset['graphicsMode'] = 'canvas2d'
      this.#syncCanvasSize()
    }
  }

  /** Builds the 3D starfield, volumetric nebulae, inclined armillary rings, and comet trails. */
  #buildScene(): void {
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(46, 16 / 9, 1, 450)
    camera.position.set(0, 14, 118)
    camera.lookAt(0, 0, 0)
    const world = new THREE.Group()
    scene.add(world)
    this.#scene = scene
    this.#camera = camera
    this.#world = world
    this.#buildStarfield(world)
    this.#buildNebulae(world)
    this.#buildOrbitsAndTrails(world)
  }

  /** Creates depth-layered 3D stars on a spherical shell around the scene. */
  #buildStarfield(world: THREE.Group): void {
    const count = this.#options.starCount
    const positions = new Float32Array(count * 3)
    const colors = new Float32Array(count * 3)
    const sizes = new Float32Array(count)
    const phases = new Float32Array(count)
    for (let i = 0; i < count; i += 1) {
      const u = seededUnit(i, 1)
      const v = seededUnit(i, 2)
      const w = seededUnit(i, 3)
      const theta = u * Math.PI * 2
      const phi = Math.acos(2 * v - 1)
      const r = 52 + w * 165
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta)
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.72
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta) - 24
      const tonePick = seededUnit(i, 4)
      const tuple =
        tonePick > 0.84
          ? this.#palette.accent
          : tonePick > 0.68
            ? this.#palette.indigo
            : this.#palette.text
      colors[i * 3] = tuple[0]
      colors[i * 3 + 1] = tuple[1]
      colors[i * 3 + 2] = tuple[2]
      sizes[i] = 1.1 + seededUnit(i, 5) * 3.1
      phases[i] = seededUnit(i, 6) * Math.PI * 2
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3))
    geo.setAttribute('aColor', new THREE.BufferAttribute(colors, 3))
    geo.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1))
    geo.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1))
    const mat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: { value: this.#time },
        uDpr: { value: Math.min(globalThis.devicePixelRatio || 1, 2) }
      }
    })
    this.#starMat = mat
    world.add(new THREE.Points(geo, mat))
  }

  /** Creates layered 3D volumetric nebula clouds in warm starlight and cool indigo. */
  #buildNebulae(world: THREE.Group): void {
    const configs: readonly {
      pos: readonly [number, number, number]
      scale: number
      color: THREE.Color
      opacity: number
    }[] = [
      {
        pos: [-68, 22, -42],
        scale: 185,
        color: tupleToThreeColor(this.#palette.accent),
        opacity: 0.28
      },
      {
        pos: [68, -18, -46],
        scale: 195,
        color: tupleToThreeColor(this.#palette.indigo),
        opacity: 0.34
      },
      {
        pos: [56, 26, -54],
        scale: 175,
        color: tupleToThreeColor(this.#palette.accent),
        opacity: 0.24
      },
      {
        pos: [-58, -26, -50],
        scale: 180,
        color: tupleToThreeColor(this.#palette.indigo),
        opacity: 0.28
      },
      {
        pos: [0, 4, -36],
        scale: 150,
        color: tupleToThreeColor(this.#palette.accent),
        opacity: 0.14
      }
    ]
    const lightMode = isLightBackground(this.#palette.bg)
    for (let i = 0; i < configs.length; i += 1) {
      const cfg = configs[i]
      if (cfg === undefined) continue
      const geo = new THREE.PlaneGeometry(cfg.scale, cfg.scale)
      const mat = new THREE.ShaderMaterial({
        vertexShader: NEBULA_VERT,
        fragmentShader: NEBULA_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: cfg.color },
          uOpacity: { value: lightMode ? 0 : cfg.opacity },
          uTime: { value: this.#time }
        }
      })
      const plane = new THREE.Mesh(geo, mat)
      plane.position.set(cfg.pos[0], cfg.pos[1], cfg.pos[2])
      world.add(plane)
      this.#nebulaMats.push(mat)
    }
  }

  /** Creates inclined 3D celestial orbit curves and animated luminous comet trails. */
  #buildOrbitsAndTrails(world: THREE.Group): void {
    const count = this.#options.orbitCount
    for (let i = 0; i < count; i += 1) {
      const track = ORBIT_TRACKS[i]
      if (track === undefined) continue
      const segments = 128
      const ringPos = new Float32Array((segments + 1) * 3)
      for (let s = 0; s <= segments; s += 1) {
        const theta = (s / segments) * Math.PI * 2
        sampleOrbitPoint(track, theta, this.#scratch)
        ringPos[s * 3] = this.#scratch[0]
        ringPos[s * 3 + 1] = this.#scratch[1]
        ringPos[s * 3 + 2] = this.#scratch[2]
      }
      const ringGeo = new THREE.BufferGeometry()
      ringGeo.setAttribute('position', new THREE.BufferAttribute(ringPos, 3))
      const color = tupleToThreeColor(resolveTrackTuple(this.#palette, track.tone))
      const ringColor = tupleToThreeColor(this.#palette.line).lerp(color, 0.42)
      const ringMat = new THREE.LineBasicMaterial({
        color: ringColor,
        transparent: true,
        opacity: i < 2 ? 0.42 : 0.26,
        depthWrite: false
      })
      this.#ringMats.push(ringMat)
      world.add(new THREE.Line(ringGeo, ringMat))

      const vertCount = track.trailLength * 2
      const trailPos = new Float32Array(vertCount * 3)
      const fade = new Float32Array(vertCount)
      const side = new Float32Array(vertCount)
      const indices: number[] = []
      for (let s = 0; s < track.trailLength; s += 1) {
        const f = s / (track.trailLength - 1)
        fade[s * 2] = f
        fade[s * 2 + 1] = f
        side[s * 2] = -1
        side[s * 2 + 1] = 1
        if (s < track.trailLength - 1) {
          const base = s * 2
          indices.push(base, base + 1, base + 2, base + 1, base + 3, base + 2)
        }
      }
      const trailGeo = new THREE.BufferGeometry()
      trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPos, 3))
      trailGeo.setAttribute('aFade', new THREE.BufferAttribute(fade, 1))
      trailGeo.setAttribute('aSide', new THREE.BufferAttribute(side, 1))
      trailGeo.setIndex(indices)
      const trailMat = new THREE.ShaderMaterial({
        vertexShader: TRAIL_VERT,
        fragmentShader: TRAIL_FRAG,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: color },
          uOpacity: { value: i < 4 ? 0.88 : 0.62 }
        }
      })
      const ribbon = new THREE.Mesh(trailGeo, trailMat)
      world.add(ribbon)

      const headPos = new Float32Array(3)
      const headGeo = new THREE.BufferGeometry()
      headGeo.setAttribute('position', new THREE.BufferAttribute(headPos, 3))
      const headMat = new THREE.ShaderMaterial({
        vertexShader: HEAD_VERT,
        fragmentShader: HEAD_FRAG,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: {
          uColor: { value: color },
          uDpr: { value: Math.min(globalThis.devicePixelRatio || 1, 2) },
          uSize: { value: i < 2 ? 26 : 16 }
        }
      })
      const head = new THREE.Points(headGeo, headMat)
      world.add(head)
      this.#trails.push({ track, positions: trailPos, ribbon, head, headPositions: headPos })
    }
  }

  /** Attaches frame scheduler, theme mutation observer, resize observer, and pointer parallax. */
  #attachObservers(): void {
    this.#unsubTheme = subscribeThemeChange(() => {
      this.#palette = resolveTokenPalette(this.#canvas)
      this.#syncPalette()
      this.#renderFrame(0)
    })
    if (typeof ResizeObserver !== 'undefined') {
      this.#resizeObs = new ResizeObserver(() => {
        this.#syncCanvasSize()
        this.#renderFrame(0)
      })
      this.#resizeObs.observe(this.#canvas)
    }
    if (this.#options.animate && !prefersReducedMotion()) {
      this.#unsubFrame = frames.subscribeVisible(this.#canvas, (dtMs) => {
        if (!this.#disposed && this.#options.animate && !prefersReducedMotion()) {
          this.#renderFrame(dtMs)
        }
      })
    }
  }

  /** Updates Three.js materials when CSS theme tokens change. */
  #syncPalette(): void {
    const accent = tupleToThreeColor(this.#palette.accent)
    const indigo = tupleToThreeColor(this.#palette.indigo)
    const lineCol = tupleToThreeColor(this.#palette.line)
    const lightMode = isLightBackground(this.#palette.bg)
    for (let i = 0; i < this.#nebulaMats.length; i += 1) {
      const mat = this.#nebulaMats[i]
      if (mat === undefined) continue
      mat.uniforms['uColor']!.value = i % 2 === 0 ? accent : indigo
      mat.uniforms['uOpacity']!.value = lightMode ? 0 : (NEBULA_BASE_OPACITIES[i] ?? 0.2)
    }
    for (const mat of this.#ringMats) mat.color.copy(lineCol)
    for (const handle of this.#trails) {
      const col = tupleToThreeColor(resolveTrackTuple(this.#palette, handle.track.tone))
      ;(handle.ribbon.material as THREE.ShaderMaterial).uniforms['uColor']!.value = col
      ;(handle.head.material as THREE.ShaderMaterial).uniforms['uColor']!.value = col
    }
  }

  /** Synchronizes canvas dimensions and camera aspect ratio with its CSS box. */
  #syncCanvasSize(): void {
    const rect = this.#canvas.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width || this.#canvas.clientWidth || 1440))
    const h = Math.max(1, Math.round(rect.height || this.#canvas.clientHeight || 900))
    if (this.#renderer !== null && this.#camera !== null) {
      this.#renderer.setSize(w, h, false)
      this.#camera.aspect = w / h
      this.#camera.updateProjectionMatrix()
    } else {
      const dpr = Math.min(globalThis.devicePixelRatio || 1, 2)
      this.#canvas.width = Math.round(w * dpr)
      this.#canvas.height = Math.round(h * dpr)
    }
  }

  /** Advances simulation time and draws one frame in WebGL2 or Canvas2D fallback. */
  #renderFrame(dtMs: number): void {
    if (this.#disposed) return
    const dt = Math.min(0.05, Math.max(0, dtMs / 1000))
    this.#time += dt * this.#options.speed
    this.#pointerX += (this.#targetPointerX - this.#pointerX) * 0.14
    this.#pointerY += (this.#targetPointerY - this.#pointerY) * 0.14
    if (this.#mode === 'webgl2') {
      this.#renderWebgl()
    } else {
      this.#renderCanvas2d()
    }
  }

  /** Renders one Three.js WebGL2 frame. */
  #renderWebgl(): void {
    if (
      this.#renderer === null ||
      this.#scene === null ||
      this.#camera === null ||
      this.#world === null
    ) {
      return
    }
    const t = this.#time
    const p = this.#options.parallax
    this.#world.position.set(
      this.#options.focusOffsetX - this.#pointerX * 14 * p,
      this.#options.focusOffsetY + this.#pointerY * 10 * p,
      0
    )
    this.#world.rotation.y = t * 0.045 + this.#pointerX * 0.56 * p
    this.#world.rotation.x = Math.sin(t * 0.08) * 0.06 - this.#pointerY * 0.38 * p
    this.#camera.position.x = Math.sin(t * 0.11) * 8 + this.#pointerX * 32 * p
    this.#camera.position.y = 14 + Math.cos(t * 0.09) * 5 - this.#pointerY * 22 * p
    this.#camera.lookAt(0, 0, 0)
    if (this.#starMat !== null) this.#starMat.uniforms['uTime']!.value = t
    for (const mat of this.#nebulaMats) mat.uniforms['uTime']!.value = t
    for (const handle of this.#trails) {
      const { track, positions, headPositions } = handle
      const headTheta = track.phase + t * track.angularSpeed
      const arcSpan = 2.15
      const dir = track.angularSpeed >= 0 ? 1 : -1
      const maxHalfWidth = track.tone === 'emerald' || track.tone === 'cyan' ? 0.72 : 0.95
      for (let s = 0; s < track.trailLength; s += 1) {
        const frac = s / (track.trailLength - 1)
        const theta = headTheta - (1 - frac) * arcSpan * dir
        sampleOrbitPoint(track, theta, this.#scratch)
        const px = this.#scratch[0]
        const py = this.#scratch[1]
        const pz = this.#scratch[2]
        const len = Math.max(0.001, Math.hypot(px, py, pz))
        const hw = maxHalfWidth * (0.15 + 0.85 * frac)
        const nx = (px / len) * hw
        const ny = (py / len) * hw
        const nz = (pz / len) * hw
        const base = s * 6
        positions[base] = px - nx
        positions[base + 1] = py - ny
        positions[base + 2] = pz - nz
        positions[base + 3] = px + nx
        positions[base + 4] = py + ny
        positions[base + 5] = pz + nz
        if (s === track.trailLength - 1) {
          headPositions[0] = px
          headPositions[1] = py
          headPositions[2] = pz
        }
      }
      ;(handle.ribbon.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true
      ;(handle.head.geometry.attributes['position'] as THREE.BufferAttribute).needsUpdate = true
    }
    this.#renderer.render(this.#scene, this.#camera)
  }

  /** Perspective Canvas2D fallback when WebGL2 is unavailable. */
  #renderCanvas2d(): void {
    const ctx = this.#canvas.getContext('2d')
    if (ctx === null) return
    const w = this.#canvas.width
    const h = this.#canvas.height
    ctx.clearRect(0, 0, w, h)
    const cx = w * 0.5
    const cy = h * 0.5
    const scale = Math.min(w, h) * 0.0085
    const count = this.#options.orbitCount
    for (let i = 0; i < count; i += 1) {
      const track = ORBIT_TRACKS[i]
      if (track === undefined) continue
      ctx.beginPath()
      for (let s = 0; s <= 64; s += 1) {
        const theta = (s / 64) * Math.PI * 2
        sampleOrbitPoint(track, theta, this.#scratch)
        const persp = 120 / (120 - this.#scratch[2])
        const px = cx + this.#scratch[0] * scale * persp
        const py = cy - this.#scratch[1] * scale * persp
        if (s === 0) ctx.moveTo(px, py)
        else ctx.lineTo(px, py)
      }
      ctx.strokeStyle = tupleToCss(this.#palette.line, 0.25)
      ctx.lineWidth = 1
      ctx.stroke()
      const headTheta = track.phase + this.#time * track.angularSpeed
      sampleOrbitPoint(track, headTheta, this.#scratch)
      const persp = 120 / (120 - this.#scratch[2])
      const hx = cx + this.#scratch[0] * scale * persp
      const hy = cy - this.#scratch[1] * scale * persp
      ctx.beginPath()
      ctx.arc(hx, hy, 4, 0, Math.PI * 2)
      ctx.fillStyle = tupleToCss(resolveTrackTuple(this.#palette, track.tone), 0.9)
      ctx.fill()
    }
  }
}
