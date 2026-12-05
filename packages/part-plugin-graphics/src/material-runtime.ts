/**
 * Shared token-resolution, theme-change observer, and WebGL2/Canvas2D material controller used by
 * all 10 `graphics:*` shader material parts. Zero hardcoded colour literals: all colours are read
 * dynamically from computed CSS theme tokens (`--bg`, `--surface`, `--line`, `--line-soft`,
 * `--text`, `--accent`, `--indigo`).
 */
import { frames, prefersReducedMotion } from './scheduler.ts'

/** Normalized RGBA tuple (`0..1`) passed directly to WebGL2 `vec4` uniforms. */
export type IRgbaTuple = readonly [number, number, number, number]

/** Resolved theme palette in both CSS string and WebGL2 normalized RGBA forms. */
export type IMaterialTokenPalette = {
  readonly bgCss: string
  readonly surfaceCss: string
  readonly lineCss: string
  readonly lineSoftCss: string
  readonly textCss: string
  readonly accentCss: string
  readonly indigoCss: string
  readonly bg: IRgbaTuple
  readonly surface: IRgbaTuple
  readonly line: IRgbaTuple
  readonly lineSoft: IRgbaTuple
  readonly text: IRgbaTuple
  readonly accent: IRgbaTuple
  readonly indigo: IRgbaTuple
}

/** Material shader definition combining a WebGL2 fragment shader and Canvas2D fallback painter. */
export type IMaterialSpec = {
  readonly id: string
  readonly animated: boolean
  readonly fragment: string
  readonly draw2d: (
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    timeSec: number,
    palette: IMaterialTokenPalette,
    params: Readonly<Record<string, unknown>>
  ) => void
  readonly uniforms?: (
    params: Readonly<Record<string, unknown>>
  ) => readonly [number, number, number, number]
}

/** Fullscreen triangle vertex shader shared by all material fragment shaders. */
const FULLSCREEN_VERTEX = `#version 300 es
precision highp float;
const vec2 POS[3] = vec2[3](vec2(-1.0, -1.0), vec2(3.0, -1.0), vec2(-1.0, 3.0));
out vec2 v_uv;
void main() {
  vec2 p = POS[gl_VertexID];
  v_uv = p * 0.5 + 0.5;
  gl_Position = vec4(p, 0.0, 1.0);
}`

/** Lazily allocated 1x1 offscreen canvas used to convert CSS colour tokens into RGBA tuples. */
let colorProbeCanvas: HTMLCanvasElement | null = null

/** Converts any valid CSS colour (including `oklch(...)` / `color-mix(...)`) into `[r, g, b, a]`. */
export function parseCssColorToRgba(cssColor: string): IRgbaTuple {
  if (typeof document === 'undefined' || cssColor.trim() === '') return [0, 0, 0, 0]
  if (colorProbeCanvas === null) {
    colorProbeCanvas = document.createElement('canvas')
    colorProbeCanvas.width = 1
    colorProbeCanvas.height = 1
  }
  const ctx = colorProbeCanvas.getContext('2d', { willReadFrequently: true })
  if (ctx === null) return [0, 0, 0, 0]
  ctx.clearRect(0, 0, 1, 1)
  ctx.fillStyle = 'rgba(0, 0, 0, 0)'
  ctx.fillStyle = cssColor
  ctx.fillRect(0, 0, 1, 1)
  const d = ctx.getImageData(0, 0, 1, 1).data
  return [d[0] / 255, d[1] / 255, d[2] / 255, d[3] / 255]
}

/** Reads a CSS custom property from `element` or `:root`, falling back to `fallbackCss`. */
function readTokenCss(
  style: CSSStyleDeclaration | null,
  name: string,
  fallbackCss: string
): string {
  /** Raw trimmed custom property value. */
  const raw = style?.getPropertyValue(name).trim() ?? ''
  return raw !== '' ? raw : fallbackCss
}

/** Resolves the active theme token palette dynamically from `getComputedStyle(host)`. */
export function resolveTokenPalette(host: Element | null): IMaterialTokenPalette {
  /** Computed style from host element or document root. */
  const style =
    typeof getComputedStyle === 'function'
      ? getComputedStyle(host ?? document.documentElement)
      : null
  /** Computed background colour used as fallback when `--bg` is absent. */
  const fallbackBg = style?.backgroundColor || 'Canvas'
  /** Computed foreground colour used as fallback when `--text` is absent. */
  const fallbackText = style?.color || 'CanvasText'
  const bgCss = readTokenCss(style, '--bg', fallbackBg)
  const surfaceCss = readTokenCss(style, '--surface', bgCss)
  const lineCss = readTokenCss(style, '--line', fallbackText)
  const lineSoftCss = readTokenCss(style, '--line-soft', lineCss)
  const textCss = readTokenCss(style, '--text', fallbackText)
  const accentCss = readTokenCss(style, '--accent', fallbackText)
  const indigoCss = readTokenCss(style, '--indigo', accentCss)
  return {
    bgCss,
    surfaceCss,
    lineCss,
    lineSoftCss,
    textCss,
    accentCss,
    indigoCss,
    bg: parseCssColorToRgba(bgCss),
    surface: parseCssColorToRgba(surfaceCss),
    line: parseCssColorToRgba(lineCss),
    lineSoft: parseCssColorToRgba(lineSoftCss),
    text: parseCssColorToRgba(textCss),
    accent: parseCssColorToRgba(accentCss),
    indigo: parseCssColorToRgba(indigoCss)
  }
}

/** Subscribes `onThemeChange` to `data-theme`, `class`, and `style` mutations on `<html>`. */
export function subscribeThemeChange(onThemeChange: () => void): () => void {
  if (typeof MutationObserver !== 'function' || typeof document === 'undefined') return () => {}
  const observer = new MutationObserver(() => onThemeChange())
  observer.observe(document.documentElement, {
    attributes: true,
    attributeFilter: ['data-theme', 'class', 'style']
  })
  return () => observer.disconnect()
}

/** Compiles one WebGL2 shader stage and returns `null` on compilation failure. */
function compileStage(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | null {
  const shader = gl.createShader(type)
  if (shader === null) return null
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    gl.deleteShader(shader)
    return null
  }
  return shader
}

/** Compiles and links the fullscreen material WebGL2 program, or returns `null` on failure. */
function linkMaterialProgram(gl: WebGL2RenderingContext, fragment: string): WebGLProgram | null {
  const vs = compileStage(gl, gl.VERTEX_SHADER, FULLSCREEN_VERTEX)
  const fs = compileStage(gl, gl.FRAGMENT_SHADER, fragment)
  if (vs === null || fs === null) {
    if (vs !== null) gl.deleteShader(vs)
    if (fs !== null) gl.deleteShader(fs)
    return null
  }
  const program = gl.createProgram()
  if (program === null) {
    gl.deleteShader(vs)
    gl.deleteShader(fs)
    return null
  }
  gl.attachShader(program, vs)
  gl.attachShader(program, fs)
  gl.linkProgram(program)
  gl.deleteShader(vs)
  gl.deleteShader(fs)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program)
    return null
  }
  return program
}

/**
 * Shared imperative controller backing all token-bound `graphics:*` shader materials. Uses WebGL2
 * when available and falls back seamlessly to Canvas2D.
 */
export class MaterialCanvasController {
  /** Host wrapper receiving `data-graphics-*` verification attributes. */
  readonly #host: HTMLElement
  /** Canvas the material draws on; a lost WebGL2 canvas is replaced by a Canvas2D one. */
  #canvas: HTMLCanvasElement
  /** Material specification (shader source, 2D fallback, uniforms). */
  readonly #spec: IMaterialSpec
  /** Active material prop values. */
  #params: Readonly<Record<string, unknown>>
  /** Active WebGL2 context, if supported and compiled cleanly. */
  #gl: WebGL2RenderingContext | null = null
  /** Compiled WebGL2 program for this material. */
  #program: WebGLProgram | null = null
  /** Empty VAO required by WebGL2 core profile for `drawArrays`. */
  #vao: WebGLVertexArrayObject | null = null
  /** Fallback Canvas2D rendering context when WebGL2 is unavailable. */
  #ctx2d: CanvasRenderingContext2D | null = null
  /** Active resolved theme token palette. */
  #palette: IMaterialTokenPalette
  /** Unsubscribe handle for the shared `FrameScheduler`. */
  #unsubFrame: (() => void) | undefined
  /** Unsubscribe handle for the theme `MutationObserver`. */
  #unsubTheme: (() => void) | undefined
  /** Resize observer keeping backing resolution synchronized with layout size. */
  #resizeObserver: ResizeObserver | undefined
  /** Whether the controller has been disposed. */
  #disposed = false
  /** Monotonic rendered frame counter exposed on `data-graphics-frame`. */
  #frameCount = 0
  /** Start timestamp for relative shader time in seconds. */
  #startTime = typeof performance !== 'undefined' ? performance.now() : 0
  /** Whether one-shot animation (e.g., `pulse`) is currently active. */
  #oneShotUntil = 0
  /**
   * Listener for the browser taking the WebGL2 context away, which it does to the oldest context
   * once a page holds more than its cap. A field initializer keeps it one stable function to
   * remove.
   */
  readonly #onContextLost = (): void => this.#fallBackTo2d()

  constructor(
    host: HTMLElement,
    canvas: HTMLCanvasElement,
    spec: IMaterialSpec,
    params: Readonly<Record<string, unknown>>
  ) {
    this.#host = host
    this.#canvas = canvas
    this.#spec = spec
    this.#params = params
    this.#palette = resolveTokenPalette(host)
  }

  /** Initializes context, observers, initial frame, and shared animation loop. */
  start(): () => void {
    this.#initContext()
    this.#syncSize()
    this.#unsubTheme = subscribeThemeChange(() => {
      this.#palette = resolveTokenPalette(this.#host)
      this.#renderFrame(this.#nowSec())
    })
    if (typeof ResizeObserver === 'function') {
      this.#resizeObserver = new ResizeObserver(() => {
        this.#syncSize()
        this.#renderFrame(this.#nowSec())
      })
      this.#resizeObserver.observe(this.#host)
    }
    this.#renderFrame(0)
    this.#syncLoop()
    return () => this.dispose()
  }

  /** Updates material props, triggers one-shot pulses if needed, and repaints cleanly. */
  update(next: Readonly<Record<string, unknown>>): void {
    if (this.#disposed) return
    /** Previous pulse trigger value for detecting one-shot restarts. */
    const prevTrigger = this.#params.trigger
    this.#params = next
    if (next.trigger !== undefined && next.trigger !== prevTrigger) {
      const durationMs = typeof next.durationMs === 'number' ? next.durationMs : 700
      this.#startTime = typeof performance !== 'undefined' ? performance.now() : 0
      this.#oneShotUntil = this.#startTime + Math.max(100, durationMs)
    }
    this.#palette = resolveTokenPalette(this.#host)
    this.#syncSize()
    this.#renderFrame(this.#nowSec())
    this.#syncLoop()
  }

  /** Releases WebGL2 resources, observers, and shared frame subscriptions. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#unsubFrame?.()
    this.#unsubFrame = undefined
    this.#unsubTheme?.()
    this.#unsubTheme = undefined
    this.#resizeObserver?.disconnect()
    this.#resizeObserver = undefined
    this.#canvas.removeEventListener('webglcontextlost', this.#onContextLost)
    if (this.#gl !== null) {
      if (this.#vao !== null) this.#gl.deleteVertexArray(this.#vao)
      if (this.#program !== null) this.#gl.deleteProgram(this.#program)
    }
    this.#gl = null
    this.#program = null
    this.#vao = null
    this.#ctx2d = null
  }

  /** Selects WebGL2 or falls back cleanly to Canvas2D. */
  #initContext(): void {
    const gl = this.#canvas.getContext('webgl2', {
      antialias: true,
      alpha: true,
      premultipliedAlpha: false
    })
    if (gl !== null) {
      const program = linkMaterialProgram(gl, this.#spec.fragment)
      if (program !== null) {
        this.#gl = gl
        this.#program = program
        this.#vao = gl.createVertexArray()
        this.#host.dataset.graphicsMode = 'webgl2'
        this.#canvas.addEventListener('webglcontextlost', this.#onContextLost)
        return
      }
    }
    this.#ctx2d = this.#canvas.getContext('2d')
    this.#host.dataset.graphicsMode = 'canvas2d'
  }

  /**
   * Swaps a canvas whose WebGL2 context was lost for a fresh Canvas2D one and repaints, so the part
   * keeps showing its material instead of a blank tile. A canvas that once held WebGL2 cannot give
   * a 2D context, so the lost canvas is hidden and a new one takes its place in the host.
   */
  #fallBackTo2d(): void {
    if (this.#disposed) return
    this.#canvas.removeEventListener('webglcontextlost', this.#onContextLost)
    this.#canvas.style.display = 'none'
    /** Replacement canvas drawn with Canvas2D. */
    const fresh = document.createElement('canvas')
    fresh.style.cssText = 'width: 100%; height: 100%; display: block;'
    this.#host.appendChild(fresh)
    this.#canvas = fresh
    this.#gl = null
    this.#program = null
    this.#vao = null
    this.#ctx2d = fresh.getContext('2d')
    this.#host.dataset.graphicsMode = 'canvas2d'
    this.#syncSize()
    this.#renderFrame(this.#nowSec())
  }

  /** Synchronizes backing canvas dimensions with element CSS size and devicePixelRatio. */
  #syncSize(): void {
    const rect = this.#host.getBoundingClientRect()
    const w = Math.max(1, Math.round(rect.width || Number(this.#params.width) || 320))
    const h = Math.max(1, Math.round(rect.height || Number(this.#params.height) || 180))
    const dpr = Math.max(1, Math.min(2, globalThis.devicePixelRatio || 1))
    const bw = Math.round(w * dpr)
    const bh = Math.round(h * dpr)
    if (this.#canvas.width !== bw || this.#canvas.height !== bh) {
      this.#canvas.width = bw
      this.#canvas.height = bh
    }
    if (this.#ctx2d !== null) {
      this.#ctx2d.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
  }

  /** Starts or stops shared-scheduler ticks respecting `prefers-reduced-motion` and props. */
  #syncLoop(): void {
    const reduced = prefersReducedMotion()
    this.#host.dataset.graphicsReducedMotion = reduced ? 'true' : 'false'
    const now = typeof performance !== 'undefined' ? performance.now() : 0
    const oneShotActive = this.#oneShotUntil > now
    const wantsAnimate =
      !this.#disposed &&
      !reduced &&
      this.#params.animate !== false &&
      (this.#spec.animated || oneShotActive)
    this.#host.dataset.graphicsAnimating = wantsAnimate ? 'true' : 'false'
    if (wantsAnimate && this.#unsubFrame === undefined) {
      this.#unsubFrame = frames.subscribeVisible(this.#host, (time) => this.#onTick(time))
    } else if (!wantsAnimate && this.#unsubFrame !== undefined) {
      this.#unsubFrame()
      this.#unsubFrame = undefined
    }
  }

  /** Handles one shared scheduler tick and stops automatically after one-shot completion. */
  #onTick(time: number): void {
    if (this.#disposed) return
    const elapsedSec = Math.max(0, (time - this.#startTime) / 1000)
    this.#renderFrame(elapsedSec)
    if (!this.#spec.animated && this.#oneShotUntil > 0 && time >= this.#oneShotUntil) {
      this.#oneShotUntil = 0
      this.#syncLoop()
    }
  }

  /** Elapsed shader time in seconds (frozen at `0` under reduced motion). */
  #nowSec(): number {
    if (prefersReducedMotion()) return 0
    const now = typeof performance !== 'undefined' ? performance.now() : this.#startTime
    return Math.max(0, (now - this.#startTime) / 1000)
  }

  /** Renders one frame via WebGL2 or Canvas2D and updates diagnostic DOM attributes. */
  #renderFrame(timeSec: number): void {
    const p = this.#palette
    const w = this.#canvas.width
    const h = this.#canvas.height
    if (this.#gl !== null && this.#program !== null) {
      const gl = this.#gl
      gl.viewport(0, 0, w, h)
      gl.clearColor(0, 0, 0, 0)
      gl.clear(gl.COLOR_BUFFER_BIT)
      gl.useProgram(this.#program)
      gl.bindVertexArray(this.#vao)
      gl.uniform2f(gl.getUniformLocation(this.#program, 'u_resolution'), w, h)
      gl.uniform1f(gl.getUniformLocation(this.#program, 'u_time'), timeSec)
      gl.uniform4f(gl.getUniformLocation(this.#program, 'u_bg'), p.bg[0], p.bg[1], p.bg[2], p.bg[3])
      gl.uniform4f(
        gl.getUniformLocation(this.#program, 'u_surface'),
        p.surface[0],
        p.surface[1],
        p.surface[2],
        p.surface[3]
      )
      gl.uniform4f(
        gl.getUniformLocation(this.#program, 'u_line'),
        p.line[0],
        p.line[1],
        p.line[2],
        p.line[3]
      )
      gl.uniform4f(
        gl.getUniformLocation(this.#program, 'u_lineSoft'),
        p.lineSoft[0],
        p.lineSoft[1],
        p.lineSoft[2],
        p.lineSoft[3]
      )
      gl.uniform4f(
        gl.getUniformLocation(this.#program, 'u_text'),
        p.text[0],
        p.text[1],
        p.text[2],
        p.text[3]
      )
      gl.uniform4f(
        gl.getUniformLocation(this.#program, 'u_accent'),
        p.accent[0],
        p.accent[1],
        p.accent[2],
        p.accent[3]
      )
      gl.uniform4f(
        gl.getUniformLocation(this.#program, 'u_indigo'),
        p.indigo[0],
        p.indigo[1],
        p.indigo[2],
        p.indigo[3]
      )
      const u = this.#spec.uniforms ? this.#spec.uniforms(this.#params) : ([0, 0, 0, 0] as const)
      gl.uniform4f(gl.getUniformLocation(this.#program, 'u_params'), u[0], u[1], u[2], u[3])
      gl.drawArrays(gl.TRIANGLES, 0, 3)
      gl.bindVertexArray(null)
    } else if (this.#ctx2d !== null) {
      const dpr = Math.max(1, Math.min(2, globalThis.devicePixelRatio || 1))
      const cssW = w / dpr
      const cssH = h / dpr
      this.#ctx2d.clearRect(0, 0, cssW, cssH)
      this.#spec.draw2d(this.#ctx2d, cssW, cssH, timeSec, p, this.#params)
    }
    this.#frameCount += 1
    this.#host.dataset.graphicsFrame = String(this.#frameCount)
    this.#host.dataset.graphicsTokenAccent = p.accentCss
    this.#host.dataset.graphicsTokenBg = p.bgCss
  }
}

/** Mounts a `MaterialCanvasController` inside a React effect and stores it on `controllerRef`. */
export function mountMaterialController(
  host: HTMLElement | null,
  canvas: HTMLCanvasElement | null,
  spec: IMaterialSpec,
  params: Readonly<Record<string, unknown>>,
  controllerRef: { current: MaterialCanvasController | null }
): (() => void) | undefined {
  if (host === null || canvas === null) return undefined
  const controller = new MaterialCanvasController(host, canvas, spec, params)
  controllerRef.current = controller
  return controller.start()
}
