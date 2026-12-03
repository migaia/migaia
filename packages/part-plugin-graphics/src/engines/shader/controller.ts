/**
 * WebGL2 fragment shader runtime controller (`ShaderController`) for `graphics:shader`
 * (`shader@1`). Manages shader compilation, live uniform updates, shared `FrameScheduler` ticks,
 * and a graceful 2D canvas fallback when WebGL2 is unavailable (e.g. headless environments).
 */
import { reportGraphicsError } from '../../error-code.ts'
import { frames, prefersReducedMotion } from '../../scheduler.ts'

/** Uniform value type supported by `graphics:shader` (scalar float or vec2/vec3/vec4 tuple). */
export type IShaderUniformValue = number | readonly number[]

/** Resolves a finite numeric uniform override with a fallback from `uniforms[key]`. */
export function resolveNumericProp(
  direct: number | undefined,
  uniforms: Readonly<Record<string, IShaderUniformValue>> | undefined,
  uniformKey: string,
  fallback: number
): number {
  if (typeof direct === 'number' && Number.isFinite(direct)) return direct
  /** Candidate uniform entry inside `uniforms`. */
  const fromMap = uniforms?.[uniformKey]
  if (typeof fromMap === 'number' && Number.isFinite(fromMap)) return fromMap
  return fallback
}

/** Live reactive parameters forwarded into `ShaderController`. */
export type IShaderParams = {
  readonly speed: number
  readonly mix: number
  readonly uniforms?: Readonly<Record<string, IShaderUniformValue>>
  readonly width?: number
  readonly height: number
  readonly animate: boolean
  readonly onError?: (detail: { code: string; message: string }) => void
}

/** Full-screen triangle vertex shader (GLSL ES 3.00). */
const VERTEX_SHADER = `#version 300 es
in vec2 position;
void main() { gl_Position = vec4(position, 0.0, 1.0); }`

/** Default procedural GLSL ES 3.00 fragment shader responding to `u_time`, `u_speed`, and `u_mix`. */
export const DEFAULT_FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform float u_time;
uniform vec2 u_resolution;
uniform float u_speed;
uniform float u_mix;
out vec4 outColor;
void main() {
  vec2 uv = gl_FragCoord.xy / max(u_resolution, vec2(1.0));
  float t = u_time * max(u_speed, 0.0);
  float wave = 0.5 + 0.5 * sin(uv.x * 6.2831 + t + cos(uv.y * 4.0 - t * 0.7));
  vec3 a = vec3(0.08, 0.28 + 0.42 * wave, 0.78);
  vec3 b = vec3(0.92, 0.34 + 0.36 * (1.0 - wave), 0.52);
  outColor = vec4(mix(a, b, clamp(u_mix, 0.0, 1.0)), 1.0);
}`

/** Compiles one WebGL2 shader stage and returns either the shader handle or the compiler log. */
function compileStage(
  gl: WebGL2RenderingContext,
  type: number,
  source: string
): WebGLShader | string {
  /** Created WebGL shader handle. */
  const shader = gl.createShader(type)
  if (!shader) return 'failed to create shader'
  gl.shaderSource(shader, source)
  gl.compileShader(shader)
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS) === true) return shader
  /** Compiler info log describing the failure. */
  const log = gl.getShaderInfoLog(shader) ?? 'shader compile error'
  gl.deleteShader(shader)
  return log
}

/** Links vertex and fragment shader sources into a WebGL2 program or returns a failure message. */
function buildProgram(gl: WebGL2RenderingContext, fragment: string): WebGLProgram | string {
  /** Compiled vertex shader handle or error text. */
  const vert = compileStage(gl, gl.VERTEX_SHADER, VERTEX_SHADER)
  if (typeof vert === 'string') return vert
  /** Compiled fragment shader handle or error text. */
  const frag = compileStage(gl, gl.FRAGMENT_SHADER, fragment)
  if (typeof frag === 'string') {
    gl.deleteShader(vert)
    return frag
  }
  /** Linked WebGL program handle. */
  const program = gl.createProgram()
  if (!program) {
    gl.deleteShader(vert)
    gl.deleteShader(frag)
    return 'failed to create program'
  }
  gl.attachShader(program, vert)
  gl.attachShader(program, frag)
  gl.linkProgram(program)
  gl.deleteShader(vert)
  gl.deleteShader(frag)
  if (gl.getProgramParameter(program, gl.LINK_STATUS) === true) return program
  /** Linker info log describing the failure. */
  const log = gl.getProgramInfoLog(program) ?? 'program link error'
  gl.deleteProgram(program)
  return log
}

/** Uploads one scalar or vector uniform value to a WebGL2 program when present. */
function uploadUniform(
  gl: WebGL2RenderingContext,
  program: WebGLProgram,
  name: string,
  value: IShaderUniformValue
): void {
  /** Resolved uniform location inside the active program. */
  const loc = gl.getUniformLocation(program, name)
  if (!loc) return
  if (typeof value === 'number') gl.uniform1f(loc, value)
  else if (value.length === 2) gl.uniform2f(loc, value[0] ?? 0, value[1] ?? 0)
  else if (value.length === 3) gl.uniform3f(loc, value[0] ?? 0, value[1] ?? 0, value[2] ?? 0)
  else if (value.length >= 4)
    gl.uniform4f(loc, value[0] ?? 0, value[1] ?? 0, value[2] ?? 0, value[3] ?? 0)
}

/**
 * Owns one mounted `<canvas>` shader lifecycle (WebGL2 or 2D fallback) synchronized to the shared
 * `FrameScheduler`. Updates `data-shader-frame` and `data-shader-mode` directly on the DOM.
 */
export class ShaderController {
  /** Host wrapper element exposing diagnostic `data-*` attributes. */
  readonly #host: HTMLDivElement
  /** Target canvas element rendered into. */
  readonly #canvas: HTMLCanvasElement
  /** Active WebGL2 context when hardware/software WebGL2 is available. */
  #gl: WebGL2RenderingContext | null = null
  /** Fallback 2D context used when WebGL2 is unavailable. */
  #ctx2d: CanvasRenderingContext2D | null = null
  /** Compiled WebGL2 program handle. */
  #program: WebGLProgram | null = null
  /** Full-screen triangle vertex buffer handle. */
  #buffer: WebGLBuffer | null = null
  /** Current reactive parameters updated from React props without re-initializing WebGL. */
  #params: IShaderParams
  /** Start timestamp in milliseconds for `u_time` calculation. */
  #startTime = 0
  /** Monotonically increasing rendered frame counter. */
  #frame = 0
  /** Active `FrameScheduler` unsubscribe handle. */
  #unsubscribe: (() => void) | undefined
  /** True after `dispose()` has cleaned up GPU resources. */
  #disposed = false

  /** Creates a controller bound to `host` and `canvas` with initial shader parameters. */
  constructor(host: HTMLDivElement, canvas: HTMLCanvasElement, params: IShaderParams) {
    this.#host = host
    this.#canvas = canvas
    this.#params = params
  }

  /** Initializes WebGL2 (or 2D fallback), draws the first frame, and returns a dispose function. */
  start(fragment: string): () => void {
    this.#startTime = performance.now()
    this.#initContext(fragment)
    this.#draw(this.#startTime)
    if (this.#params.animate && !prefersReducedMotion()) {
      this.#unsubscribe = frames.subscribe((now) => this.#draw(now))
    }
    return () => this.dispose()
  }

  /** Updates reactive uniform/speed/mix parameters live and re-renders when paused. */
  updateParams(next: IShaderParams): void {
    this.#params = next
    if (!this.#disposed && !this.#unsubscribe) this.#draw(performance.now())
  }

  /** Unsubscribes from `FrameScheduler` and frees all WebGL2 buffers and programs. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    if (this.#gl && this.#buffer) this.#gl.deleteBuffer(this.#buffer)
    if (this.#gl && this.#program) this.#gl.deleteProgram(this.#program)
    this.#buffer = null
    this.#program = null
    this.#gl = null
    this.#ctx2d = null
  }

  /** Acquires WebGL2 and compiles `fragment`, falling back to 2D canvas on failure. */
  #initContext(fragment: string): void {
    /** Attempted WebGL2 rendering context. */
    const gl = this.#canvas.getContext('webgl2')
    if (!gl) {
      this.#enterFallback('CONTEXT_UNAVAILABLE', 'WebGL2 context unavailable; using 2D fallback')
      return
    }
    /** Linked WebGL2 program or error log string. */
    const linked = buildProgram(gl, fragment)
    if (typeof linked === 'string') {
      this.#enterFallback('SHADER_FAILED', linked)
      return
    }
    this.#gl = gl
    this.#program = linked
    this.#buffer = gl.createBuffer()
    gl.bindBuffer(gl.ARRAY_BUFFER, this.#buffer)
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
    /** Vertex position attribute location. */
    const pos = gl.getAttribLocation(linked, 'position')
    if (pos >= 0) {
      gl.enableVertexAttribArray(pos)
      gl.vertexAttribPointer(pos, 2, gl.FLOAT, false, 0, 0)
    }
    this.#host.dataset.shaderMode = 'webgl2'
  }

  /** Switches rendering to a 2D gradient fallback and reports the coded graphics error once. */
  #enterFallback(code: 'CONTEXT_UNAVAILABLE' | 'SHADER_FAILED', message: string): void {
    /** Coded error reported to core listeners and component callback. */
    const coded = reportGraphicsError(code, message)
    this.#params.onError?.({ code: coded.code, message: coded.message })
    this.#ctx2d = this.#canvas.getContext('2d')
    this.#host.dataset.shaderMode = '2d-fallback'
  }

  /** Resizes the backing canvas to DPR and draws one WebGL2 or 2D fallback frame. */
  #draw(now: number): void {
    if (this.#disposed) return
    /** Device pixel ratio clamped to at least 1. */
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1)
    /** Measured CSS width of the canvas element. */
    const rect = this.#canvas.getBoundingClientRect()
    /** Backing pixel width. */
    const w = Math.max(1, Math.round((this.#params.width ?? (rect.width || 320)) * dpr))
    /** Backing pixel height. */
    const h = Math.max(1, Math.round(this.#params.height * dpr))
    if (this.#canvas.width !== w || this.#canvas.height !== h) {
      this.#canvas.width = w
      this.#canvas.height = h
    }
    /** Elapsed time in seconds since controller start. */
    const elapsed = (now - this.#startTime) / 1000
    if (this.#gl && this.#program) this.#drawWebGL(w, h, elapsed)
    else if (this.#ctx2d) this.#drawFallback2D(w, h, elapsed)
    this.#frame += 1
    /** Stringified frame counter written to DOM verification attributes. */
    const frameText = String(this.#frame)
    this.#host.dataset.shaderFrame = frameText
    this.#canvas.dataset.shaderFrame = frameText
  }

  /** Executes the WebGL2 draw call with built-in and custom reactive uniforms. */
  #drawWebGL(w: number, h: number, elapsed: number): void {
    /** Active WebGL2 context. */
    const gl = this.#gl
    /** Active linked WebGL2 program. */
    const program = this.#program
    if (!gl || !program) return
    gl.viewport(0, 0, w, h)
    gl.useProgram(program)
    uploadUniform(gl, program, 'u_time', elapsed)
    uploadUniform(gl, program, 'u_resolution', [w, h])
    uploadUniform(gl, program, 'u_speed', this.#params.speed)
    uploadUniform(gl, program, 'u_mix', this.#params.mix)
    for (const [name, value] of Object.entries(this.#params.uniforms ?? {})) {
      uploadUniform(gl, program, name, value)
    }
    gl.drawArrays(gl.TRIANGLES, 0, 3)
  }

  /** Renders a deterministic animated 2D gradient driven by `speed` and `mix` when WebGL2 is absent. */
  #drawFallback2D(w: number, h: number, elapsed: number): void {
    /** Active 2D canvas context. */
    const ctx = this.#ctx2d
    if (!ctx) return
    /** Animated phase angle scaled by live `speed`. */
    const phase = elapsed * Math.max(0, this.#params.speed)
    /** Clamped color blend ratio from live `mix`. */
    const mixVal = Math.max(0, Math.min(1, this.#params.mix))
    /** Animated horizontal gradient approximating the fragment shader. */
    const grad = ctx.createLinearGradient(0, 0, w, h)
    /** Dynamic starting hue angle. */
    const hueA = Math.round((210 + Math.sin(phase) * 35 + mixVal * 120) % 360)
    /** Dynamic ending hue angle. */
    const hueB = Math.round((320 + Math.cos(phase * 0.7) * 35 - mixVal * 80 + 360) % 360)
    grad.addColorStop(0, `hsl(${hueA}, 76%, 46%)`)
    grad.addColorStop(1, `hsl(${hueB}, 72%, 52%)`)
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, w, h)
  }
}

/** Mounts a `ShaderController` inside a React effect and stores it on `ref`. */
export function mountShaderController(
  host: HTMLDivElement | null,
  canvas: HTMLCanvasElement | null,
  fragment: string,
  params: IShaderParams,
  controllerRef: { current: ShaderController | null }
): (() => void) | undefined {
  if (!host || !canvas) return undefined
  /** Newly created shader controller bound to the mounted canvas. */
  const controller = new ShaderController(host, canvas, params)
  controllerRef.current = controller
  return controller.start(fragment)
}
