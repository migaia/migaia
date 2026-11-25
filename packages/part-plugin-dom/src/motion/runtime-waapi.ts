/**
 * Zero-dependency Web Animations API (WAAPI) motion runtime (`plugins/motion/runtime-waapi.ts`).
 * Default engine for `node.motion`; supports all 6 triggers (`enter`, `exit`, `hover`, `press`,
 * `inView`, `state`), honors `prefers-reduced-motion`, and marks deterministic `data-motion-*`
 * attrs.
 */
import { useEffect, useRef, type RefObject } from 'react'
import {
  applyFinalStyles,
  markMotionMount,
  markMotionRun,
  MotionEngine,
  MotionTrigger,
  normalizeTriggers,
  prefersReducedMotion,
  resolveMotion,
  type IMotionProps,
  type IMotionSpec,
  type IResolvedMotion
} from './presets.ts'

/**
 * Converts resolved motion properties into a WAAPI `Keyframe[]` array for forward or reverse
 * playback.
 */
function buildWaapiKeyframes(resolved: IResolvedMotion, reverse: boolean): Keyframe[] {
  if (resolved.keyframes !== undefined && resolved.keyframes.length > 0) {
    /** Ordered keyframe list copied once so reversed playback never mutates the preset catalog. */
    const frames: Keyframe[] = []
    if (reverse) {
      for (let i = resolved.keyframes.length - 1; i >= 0; i -= 1) {
        frames.push({ ...resolved.keyframes[i] } as Keyframe)
      }
    } else {
      for (let i = 0; i < resolved.keyframes.length; i += 1) {
        frames.push({ ...resolved.keyframes[i] } as Keyframe)
      }
    }
    return frames
  }
  /** Starting keyframe object. */
  const start: IMotionProps = reverse ? resolved.to : resolved.from
  /** Ending keyframe object. */
  const end: IMotionProps = reverse ? resolved.from : resolved.to
  return [{ ...start } as Keyframe, { ...end } as Keyframe]
}

/**
 * Per-element WAAPI motion lifecycle controller owning listeners, IntersectionObserver, and
 * playback.
 */
class WaapiMotionController {
  /** Target DOM element animated by this controller. */
  readonly #el: HTMLElement
  /** Declarative motion spec bound to this controller. */
  readonly #spec: IMotionSpec
  /** Normalized ordered triggers active on this element. */
  readonly #triggers: readonly MotionTrigger[]
  /** Fast O(1) lookup set of active triggers. */
  readonly #triggerSet: ReadonlySet<MotionTrigger>
  /** Active IntersectionObserver for `inView` trigger, if configured. */
  #observer: IntersectionObserver | undefined
  /** Tracks previous intersection state for edge-triggered `inView` runs. */
  #wasInView = false
  /** Currently running WAAPI `Animation` instance, if any. */
  #activeAnim: Animation | undefined
  /** Guards idempotent disposal. */
  #disposed = false

  /** Pointer-enter listener for `hover` forward motion. */
  readonly #onPointerEnter = (): void => {
    this.play(MotionTrigger.hover, false)
  }

  /** Pointer-leave listener for `hover` reverse motion. */
  readonly #onPointerLeave = (): void => {
    this.play(MotionTrigger.hover, true)
  }

  /** Pointer-down listener for `press` forward motion. */
  readonly #onPointerDown = (): void => {
    this.play(MotionTrigger.press, false)
  }

  /** Pointer-up/cancel listener for `press` reverse motion. */
  readonly #onPointerUp = (): void => {
    this.play(MotionTrigger.press, true)
  }

  /** IntersectionObserver callback firing `inView` once per enter edge. */
  readonly #onIntersect = (entries: IntersectionObserverEntry[]): void => {
    /** Effective intersection visibility threshold. */
    const threshold = this.#spec.threshold ?? 0.1
    for (const entry of entries) {
      /** True when the element meets the configured visibility threshold. */
      const visible = entry.isIntersecting && entry.intersectionRatio >= threshold
      if (visible && !this.#wasInView) this.play(MotionTrigger.inView, false)
      this.#wasInView = visible
    }
  }

  /** Creates a WAAPI controller bound to `el` and `spec`. */
  constructor(el: HTMLElement, spec: IMotionSpec) {
    this.#el = el
    this.#spec = spec
    this.#triggers = normalizeTriggers(spec.trigger)
    this.#triggerSet = new Set(this.#triggers)
  }

  /** Returns `true` when this active controller already manages `(el, spec)`. */
  matches(el: HTMLElement, spec: IMotionSpec): boolean {
    return !this.#disposed && this.#el === el && this.#spec === spec
  }

  /** Attaches configured trigger listeners/observers and runs `enter` when enabled. */
  mount(): void {
    markMotionMount(this.#el, MotionEngine.waapi, this.#triggers)
    if (this.#triggerSet.has(MotionTrigger.hover)) {
      this.#el.addEventListener('pointerenter', this.#onPointerEnter)
      this.#el.addEventListener('pointerleave', this.#onPointerLeave)
    }
    if (this.#triggerSet.has(MotionTrigger.press)) {
      this.#el.addEventListener('pointerdown', this.#onPointerDown)
      this.#el.addEventListener('pointerup', this.#onPointerUp)
      this.#el.addEventListener('pointercancel', this.#onPointerUp)
    }
    if (this.#triggerSet.has(MotionTrigger.inView) && typeof IntersectionObserver !== 'undefined') {
      /** Configured visibility threshold in `[0, 1]`. */
      const threshold = this.#spec.threshold ?? 0.1
      this.#observer = new IntersectionObserver(this.#onIntersect, {
        threshold,
        rootMargin: this.#spec.rootMargin
      })
      this.#observer.observe(this.#el)
    }
    if (this.#triggerSet.has(MotionTrigger.enter)) {
      this.play(MotionTrigger.enter, false)
    }
  }

  /** Plays a forward or reverse WAAPI animation, or snaps immediately under reduced motion. */
  play(trigger: MotionTrigger, reverse: boolean): void {
    /** Resolved keyframes and timing options for this spec. */
    const resolved = resolveMotion(this.#spec)
    this.#activeAnim?.cancel()
    this.#activeAnim = undefined

    if (prefersReducedMotion() || typeof this.#el.animate !== 'function') {
      applyFinalStyles(this.#el, reverse ? resolved.from : resolved.to)
      markMotionRun(this.#el, MotionEngine.waapi, trigger, true)
      return
    }

    /** WAAPI keyframe list ordered by direction. */
    const frames = buildWaapiKeyframes(resolved, reverse)
    this.#activeAnim = this.#el.animate(frames, {
      duration: resolved.duration,
      delay: resolved.delay,
      easing: resolved.easing,
      fill: 'both'
    })
    markMotionRun(this.#el, MotionEngine.waapi, trigger, false)
  }

  /** Fires the `state` trigger when the bound `stateKey` changes. */
  onStateChange(): void {
    if (!this.#disposed && this.#triggerSet.has(MotionTrigger.state)) {
      this.play(MotionTrigger.state, false)
    }
  }

  /** Detaches listeners/observers, cancels active playback, and fires `exit` when configured. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    if (this.#triggerSet.has(MotionTrigger.hover)) {
      this.#el.removeEventListener('pointerenter', this.#onPointerEnter)
      this.#el.removeEventListener('pointerleave', this.#onPointerLeave)
    }
    if (this.#triggerSet.has(MotionTrigger.press)) {
      this.#el.removeEventListener('pointerdown', this.#onPointerDown)
      this.#el.removeEventListener('pointerup', this.#onPointerUp)
      this.#el.removeEventListener('pointercancel', this.#onPointerUp)
    }
    this.#observer?.disconnect()
    this.#observer = undefined
    this.#activeAnim?.cancel()
    this.#activeAnim = undefined
    if (this.#triggerSet.has(MotionTrigger.exit)) {
      this.play(MotionTrigger.exit, true)
    }
  }
}

/** Reconciles the mounted WAAPI controller against the current ref element and spec. */
function syncWaapiController(
  ref: RefObject<HTMLElement | null>,
  ctrlRef: RefObject<WaapiMotionController | null>,
  spec: IMotionSpec
): void {
  /** Current DOM element referenced by the host node. */
  const el = ref.current
  /** Previously mounted controller instance, if any. */
  const current = ctrlRef.current
  if (el === null) {
    if (current !== null) {
      current.dispose()
      ctrlRef.current = null
    }
    return
  }
  if (current !== null && current.matches(el, spec)) return
  current?.dispose()
  /** Newly mounted controller for `(el, spec)`. */
  const next = new WaapiMotionController(el, spec)
  ctrlRef.current = next
  next.mount()
}

/** Disposes any active WAAPI controller when the owning component unmounts. */
function unmountWaapiController(ctrlRef: RefObject<WaapiMotionController | null>): void {
  ctrlRef.current?.dispose()
  ctrlRef.current = null
}

/** Returns an unmount cleanup callback for `useEffect` without nested callbacks. */
function createWaapiUnmount(ctrlRef: RefObject<WaapiMotionController | null>): () => void {
  return () => unmountWaapiController(ctrlRef)
}

/** Triggers the `state` motion animation when `stateKey` changes after initial mount. */
function syncWaapiState(
  stateRef: RefObject<{ initialized: boolean; prev: unknown }>,
  ctrlRef: RefObject<WaapiMotionController | null>,
  stateKey: unknown
): void {
  if (!stateRef.current.initialized) {
    stateRef.current.initialized = true
    stateRef.current.prev = stateKey
    return
  }
  if (Object.is(stateRef.current.prev, stateKey)) return
  stateRef.current.prev = stateKey
  ctrlRef.current?.onStateChange()
}

/**
 * React hook driving WAAPI motion on `ref` according to `spec` and optional reactive `stateKey`.
 * Zero external dependencies; handles all 6 triggers and `prefers-reduced-motion`.
 */
export function useWaapiMotion(
  ref: RefObject<HTMLElement | null>,
  spec: IMotionSpec,
  stateKey?: unknown
): void {
  /** Mounted WAAPI controller instance retained across renders. */
  const ctrlRef = useRef<WaapiMotionController | null>(null)
  /** Tracks previous `stateKey` value to detect transitions for the `state` trigger. */
  const stateRef = useRef<{ initialized: boolean; prev: unknown }>({
    initialized: false,
    prev: stateKey
  })

  useEffect(() => syncWaapiController(ref, ctrlRef, spec))
  useEffect(() => createWaapiUnmount(ctrlRef), [])
  useEffect(() => syncWaapiState(stateRef, ctrlRef, stateKey), [stateKey])
}
