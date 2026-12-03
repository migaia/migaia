/**
 * 2D canvas scene controller (`SceneCanvasController`) for `graphics:scene` (`scene@1`). Renders
 * declarative vector shapes or an animated orbital grid on a DPR-scaled 2D canvas driven by the
 * shared `FrameScheduler` (`frames`).
 */
import { reportGraphicsError } from '../../error-code.ts'
import { frames, prefersReducedMotion } from '../../scheduler.ts'

/** One declarative shape node in a 2D scene document. */
export type ISceneShape = {
  readonly id: string
  readonly kind: 'rect' | 'circle' | 'line' | 'text'
  readonly x?: number
  readonly y?: number
  readonly width?: number
  readonly height?: number
  readonly r?: number
  readonly x2?: number
  readonly y2?: number
  readonly fill?: string
  readonly stroke?: string
  readonly text?: string
}

/** Declarative 2D scene document rendered by `GraphicsScene`. */
export type ISceneDocument = {
  readonly background?: string
  readonly shapes?: readonly ISceneShape[]
}

/** Reactive configuration passed to `SceneCanvasController`. */
export type ISceneParams = {
  readonly document?: ISceneDocument
  readonly speed: number
  readonly width?: number
  readonly height: number
  readonly animate: boolean
}

/** Draws one declarative shape onto the 2D canvas context. */
function drawShape(ctx: CanvasRenderingContext2D, shape: ISceneShape, phase: number): void {
  /** Gentle horizontal pulse offset applied during animation. */
  const bob = Math.sin(phase) * 4
  if (shape.kind === 'circle') {
    ctx.beginPath()
    ctx.arc(shape.x ?? 60, (shape.y ?? 60) + bob, shape.r ?? 18, 0, Math.PI * 2)
    ctx.fillStyle = shape.fill ?? '#2563eb'
    ctx.fill()
    if (shape.stroke) {
      ctx.strokeStyle = shape.stroke
      ctx.stroke()
    }
    return
  }
  if (shape.kind === 'line') {
    ctx.beginPath()
    ctx.moveTo(shape.x ?? 0, shape.y ?? 0)
    ctx.lineTo(shape.x2 ?? 120, shape.y2 ?? 0)
    ctx.strokeStyle = shape.stroke ?? '#0f172a'
    ctx.lineWidth = 2
    ctx.stroke()
    return
  }
  if (shape.kind === 'text') {
    ctx.fillStyle = shape.fill ?? '#0f172a'
    ctx.font = '600 14px ui-sans-serif, system-ui, sans-serif'
    ctx.fillText(shape.text ?? '', shape.x ?? 12, shape.y ?? 24)
    return
  }
  ctx.fillStyle = shape.fill ?? '#2563eb'
  ctx.fillRect(shape.x ?? 16, (shape.y ?? 16) + bob, shape.width ?? 48, shape.height ?? 36)
  if (shape.stroke) {
    ctx.strokeStyle = shape.stroke
    ctx.strokeRect(shape.x ?? 16, (shape.y ?? 16) + bob, shape.width ?? 48, shape.height ?? 36)
  }
}

/** Draws the default animated orbital vector scene when no custom shapes are supplied. */
function drawDefaultScene(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  phase: number
): void {
  /** Canvas center X coordinate. */
  const cx = w * 0.5
  /** Canvas center Y coordinate. */
  const cy = h * 0.5
  /** Base orbit radius scaled to fit the smaller dimension. */
  const radius = Math.min(w, h) * 0.3
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(cx, cy, radius, 0, Math.PI * 2)
  ctx.stroke()

  /** Fixed 3-satellite count (compile-time constant bound). */
  const satCount = 3
  for (let i = 0; i < satCount; i += 1) {
    /** Satellite orbital angle in radians. */
    const angle = phase + (i * Math.PI * 2) / satCount
    /** Satellite X position. */
    const sx = cx + Math.cos(angle) * radius
    /** Satellite Y position. */
    const sy = cy + Math.sin(angle) * radius
    ctx.beginPath()
    ctx.arc(sx, sy, 9, 0, Math.PI * 2)
    ctx.fillStyle = i === 0 ? '#38bdf8' : i === 1 ? '#818cf8' : '#34d399'
    ctx.fill()
  }
}

/**
 * Owns one mounted 2D `<canvas>` scene synchronized to the shared `FrameScheduler`. Increments
 * `data-scene-frame` directly on the DOM without React re-renders.
 */
export class SceneCanvasController {
  /** Wrapper element receiving `data-scene-frame`. */
  readonly #host: HTMLDivElement
  /** Target 2D canvas element. */
  readonly #canvas: HTMLCanvasElement
  /** Active 2D rendering context. */
  #ctx: CanvasRenderingContext2D | null = null
  /** Current reactive scene parameters. */
  #params: ISceneParams
  /** Start timestamp in milliseconds. */
  #startTime = 0
  /** Monotonic rendered frame counter. */
  #frame = 0
  /** Active `FrameScheduler` unsubscribe handle. */
  #unsubscribe: (() => void) | undefined
  /** True after disposal. */
  #disposed = false

  /** Creates a 2D scene controller bound to `host` and `canvas`. */
  constructor(host: HTMLDivElement, canvas: HTMLCanvasElement, params: ISceneParams) {
    this.#host = host
    this.#canvas = canvas
    this.#params = params
  }

  /** Acquires 2D context, renders initial frame, subscribes to `frames`, and returns cleanup. */
  start(): () => void {
    this.#ctx = this.#canvas.getContext('2d')
    this.#startTime = performance.now()
    this.#draw(this.#startTime)
    if (this.#params.animate && !prefersReducedMotion()) {
      this.#unsubscribe = frames.subscribe((now) => this.#draw(now))
    }
    return () => this.dispose()
  }

  /** Updates scene parameters live without resetting the frame subscription. */
  updateParams(next: ISceneParams): void {
    this.#params = next
    if (!this.#disposed && !this.#unsubscribe) this.#draw(performance.now())
  }

  /** Finds the topmost shape containing CSS point `(x, y)` inside the scene document. */
  hitTest(x: number, y: number): string | undefined {
    /** Shapes declared on the current document. */
    const shapes = this.#params.document?.shapes ?? []
    for (let i = shapes.length - 1; i >= 0; i -= 1) {
      const shape = shapes[i]
      if (shape.kind === 'circle') {
        const dx = x - (shape.x ?? 60)
        const dy = y - (shape.y ?? 60)
        const r = shape.r ?? 18
        if (dx * dx + dy * dy <= r * r) return shape.id
      } else {
        const sx = shape.x ?? 16
        const sy = shape.y ?? 16
        const sw = shape.width ?? 48
        const sh = shape.height ?? 36
        if (x >= sx && x <= sx + sw && y >= sy && y <= sy + sh) return shape.id
      }
    }
    return undefined
  }

  /** Stops the shared-scheduler subscription and releases context references. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#unsubscribe?.()
    this.#unsubscribe = undefined
    this.#ctx = null
  }

  /** Draws one DPR-scaled frame of the 2D scene and updates `data-scene-frame`. */
  #draw(now: number): void {
    if (this.#disposed) return
    /** Device pixel ratio. */
    const dpr = Math.max(1, globalThis.devicePixelRatio || 1)
    /** Measured CSS width of the canvas. */
    const rect = this.#canvas.getBoundingClientRect()
    /** Logical CSS width. */
    const cssW = Math.max(1, this.#params.width ?? (rect.width || 480))
    /** Logical CSS height. */
    const cssH = Math.max(1, this.#params.height)
    /** Backing pixel width. */
    const pxW = Math.round(cssW * dpr)
    /** Backing pixel height. */
    const pxH = Math.round(cssH * dpr)
    if (this.#canvas.width !== pxW || this.#canvas.height !== pxH) {
      this.#canvas.width = pxW
      this.#canvas.height = pxH
    }
    if (this.#ctx) {
      try {
        this.#ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
        this.#ctx.fillStyle = this.#params.document?.background ?? '#0f172a'
        this.#ctx.fillRect(0, 0, cssW, cssH)
        /** Animated phase scaled by live `speed`. */
        const phase = ((now - this.#startTime) / 1000) * Math.max(0, this.#params.speed)
        /** Custom shapes list when provided. */
        const shapes = this.#params.document?.shapes
        if (shapes && shapes.length > 0) {
          for (const shape of shapes) drawShape(this.#ctx, shape, phase)
        } else {
          drawDefaultScene(this.#ctx, cssW, cssH, phase)
        }
      } catch (error) {
        reportGraphicsError('DRAW_FAILED', '2D scene draw failed', error)
        this.#unsubscribe?.()
        this.#unsubscribe = undefined
      }
    }
    this.#frame += 1
    /** Stringified frame count for DOM verification. */
    const frameText = String(this.#frame)
    this.#host.dataset.sceneFrame = frameText
    this.#canvas.dataset.sceneFrame = frameText
  }
}

/** Mounts a `SceneCanvasController` inside a React effect and stores it on `controllerRef`. */
export function mountSceneController(
  host: HTMLDivElement | null,
  canvas: HTMLCanvasElement | null,
  params: ISceneParams,
  controllerRef: { current: SceneCanvasController | null }
): (() => void) | undefined {
  if (!host || !canvas) return undefined
  /** Newly created 2D scene controller. */
  const controller = new SceneCanvasController(host, canvas, params)
  controllerRef.current = controller
  return controller.start()
}
