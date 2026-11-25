/**
 * Opt-in GSAP (`gsap@3.13.0`) motion runtime (`plugins/motion/runtime-gsap.ts`). ONLY imported by
 * generated pages that declare `motion.engine === 'gsap'`, ensuring pages without GSAP never pull
 * `gsap` into their production bundle chunks.
 */
import { gsap } from 'gsap'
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
  type IMotionSpec
} from './presets.ts'

/**
 * Maps common CSS easing keywords to equivalent GSAP ease identifiers, passing custom GSAP eases
 * through.
 */
function mapGsapEase(easing: string): string {
  if (easing === 'linear') return 'none'
  if (easing === 'ease-out') return 'power2.out'
  if (easing === 'ease-in') return 'power2.in'
  if (easing === 'ease-in-out') return 'power2.inOut'
  if (easing.startsWith('cubic-bezier(')) return 'power2.out'
  return easing
}

/** Per-element GSAP motion lifecycle controller owning listeners, IntersectionObserver, and tweens. */
class GsapMotionController {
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
  /** Currently running GSAP tween or timeline, if any. */
  #activeTween: gsap.core.Tween | gsap.core.Timeline | undefined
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

  /** Creates a GSAP controller bound to `el` and `spec`. */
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
    markMotionMount(this.#el, MotionEngine.gsap, this.#triggers)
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

  /** Plays a forward or reverse GSAP tween/timeline, or snaps immediately under reduced motion. */
  play(trigger: MotionTrigger, reverse: boolean): void {
    /** Resolved keyframes and timing options for this spec. */
    const resolved = resolveMotion(this.#spec)
    this.#activeTween?.kill()
    this.#activeTween = undefined

    if (prefersReducedMotion()) {
      applyFinalStyles(this.#el, reverse ? resolved.from : resolved.to)
      markMotionRun(this.#el, MotionEngine.gsap, trigger, true)
      return
    }

    /** Animation duration converted from milliseconds to GSAP seconds. */
    const durationSec = Math.max(0, resolved.duration) / 1000
    /** Animation delay converted from milliseconds to GSAP seconds. */
    const delaySec = Math.max(0, resolved.delay) / 1000
    /** GSAP ease name mapped from CSS easing string. */
    const ease = mapGsapEase(resolved.easing)

    if (resolved.keyframes !== undefined && resolved.keyframes.length > 1) {
      /** Multi-step GSAP timeline executing preset keyframes sequentially. */
      const timeline = gsap.timeline({ delay: delaySec })
      /** Step duration evenly divided across transitions. */
      const stepSec = durationSec / (resolved.keyframes.length - 1)
      if (reverse) {
        for (let i = resolved.keyframes.length - 2; i >= 0; i -= 1) {
          timeline.to(this.#el, { ...resolved.keyframes[i], duration: stepSec, ease })
        }
      } else {
        for (let i = 1; i < resolved.keyframes.length; i += 1) {
          timeline.to(this.#el, { ...resolved.keyframes[i], duration: stepSec, ease })
        }
      }
      this.#activeTween = timeline
    } else {
      /** Starting properties for this playback direction. */
      const startProps: IMotionProps = reverse ? resolved.to : resolved.from
      /** Target properties for this playback direction. */
      const endProps: IMotionProps = reverse ? resolved.from : resolved.to
      if (Object.keys(startProps).length > 0) {
        this.#activeTween = gsap.fromTo(
          this.#el,
          { ...startProps },
          { ...endProps, duration: durationSec, delay: delaySec, ease }
        )
      } else {
        this.#activeTween = gsap.to(this.#el, {
          ...endProps,
          duration: durationSec,
          delay: delaySec,
          ease
        })
      }
    }
    markMotionRun(this.#el, MotionEngine.gsap, trigger, false)
  }

  /** Fires the `state` trigger when the bound `stateKey` changes. */
  onStateChange(): void {
    if (!this.#disposed && this.#triggerSet.has(MotionTrigger.state)) {
      this.play(MotionTrigger.state, false)
    }
  }

  /** Detaches listeners/observers, kills active tween, and fires `exit` when configured. */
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
    this.#activeTween?.kill()
    this.#activeTween = undefined
    if (this.#triggerSet.has(MotionTrigger.exit)) {
      this.play(MotionTrigger.exit, true)
    }
  }
}

/** Reconciles the mounted GSAP controller against the current ref element and spec. */
function syncGsapController(
  ref: RefObject<HTMLElement | null>,
  ctrlRef: RefObject<GsapMotionController | null>,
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
  /** Newly mounted GSAP controller for `(el, spec)`. */
  const next = new GsapMotionController(el, spec)
  ctrlRef.current = next
  next.mount()
}

/** Disposes any active GSAP controller when the owning component unmounts. */
function unmountGsapController(ctrlRef: RefObject<GsapMotionController | null>): void {
  ctrlRef.current?.dispose()
  ctrlRef.current = null
}

/** Returns an unmount cleanup callback for `useEffect` without nested callbacks. */
function createGsapUnmount(ctrlRef: RefObject<GsapMotionController | null>): () => void {
  return () => unmountGsapController(ctrlRef)
}

/** Triggers the `state` GSAP animation when `stateKey` changes after initial mount. */
function syncGsapState(
  stateRef: RefObject<{ initialized: boolean; prev: unknown }>,
  ctrlRef: RefObject<GsapMotionController | null>,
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
 * React hook driving GSAP motion on `ref` according to `spec` and optional reactive `stateKey`.
 * Handles all 6 triggers and honors `prefers-reduced-motion`.
 */
export function useGsapMotion(
  ref: RefObject<HTMLElement | null>,
  spec: IMotionSpec,
  stateKey?: unknown
): void {
  /** Mounted GSAP controller instance retained across renders. */
  const ctrlRef = useRef<GsapMotionController | null>(null)
  /** Tracks previous `stateKey` value to detect transitions for the `state` trigger. */
  const stateRef = useRef<{ initialized: boolean; prev: unknown }>({
    initialized: false,
    prev: stateKey
  })

  useEffect(() => syncGsapController(ref, ctrlRef, spec))
  useEffect(() => createGsapUnmount(ctrlRef), [])
  useEffect(() => syncGsapState(stateRef, ctrlRef, stateKey), [stateKey])
}
