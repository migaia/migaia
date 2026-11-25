/**
 * Shared motion preset definitions, schema types, reduced-motion detection, and DOM marker helpers
 * (`plugins/motion/presets.ts`). Imported by both zero-dependency WAAPI and opt-in GSAP runtimes.
 */
import {
  createMotionError,
  ERROR_SOURCE,
  MOTION_ERROR_SOURCE,
  MotionErrorCode
} from './error-code.ts'

export { createMotionError, ERROR_SOURCE, MOTION_ERROR_SOURCE, MotionErrorCode }

/** Supported motion triggers (6 canonical browser interaction and lifecycle triggers). */
export const MotionTrigger = {
  enter: 'enter',
  exit: 'exit',
  hover: 'hover',
  press: 'press',
  inView: 'inView',
  state: 'state'
} as const

/** Union of all 6 supported motion trigger names. */
export type MotionTrigger = keyof typeof MotionTrigger

/** Supported animation runtime engines (`waapi` zero-dep default, `gsap` opt-in). */
export const MotionEngine = {
  waapi: 'waapi',
  gsap: 'gsap'
} as const

/** Union of supported animation engine identifiers. */
export type MotionEngine = keyof typeof MotionEngine

/** Built-in named motion presets. */
export const MotionPreset = {
  fade: 'fade',
  slideUp: 'slideUp',
  scale: 'scale',
  pop: 'pop',
  shake: 'shake'
} as const

/** Union of built-in motion preset identifiers. */
export type MotionPreset = keyof typeof MotionPreset

/** Animatable CSS/transform property map used in `from`, `to`, and preset keyframes. */
export type IMotionProps = Readonly<Record<string, string | number>>

/** Declarative motion layer specification attached to a page node (`node.motion`). */
export type IMotionSpec = {
  /** One or more triggers activating the animation (defaults to `'enter'`). */
  readonly trigger?: MotionTrigger | readonly MotionTrigger[]
  /** Named preset (`fade`, `slideUp`, `scale`, `pop`, `shake`). */
  readonly preset?: MotionPreset
  /** Animation runtime engine: default `'waapi'` (zero deps) or opt-in `'gsap'`. */
  readonly engine?: MotionEngine
  /** Animation duration in milliseconds. */
  readonly duration?: number
  /** Animation delay in milliseconds. */
  readonly delay?: number
  /** CSS easing string (WAAPI) or GSAP ease identifier. */
  readonly easing?: string
  /** Optional explicit starting properties overriding preset `from`. */
  readonly from?: IMotionProps
  /** Optional explicit target properties overriding preset `to`. */
  readonly to?: IMotionProps
  /** Reactive binding or literal value driving the `'state'` trigger on change. */
  readonly state?: unknown
  /** IntersectionObserver threshold in `[0, 1]` for the `'inView'` trigger (default `0.1`). */
  readonly threshold?: number
  /** Optional IntersectionObserver `rootMargin` for the `'inView'` trigger. */
  readonly rootMargin?: string
}

/** Resolved keyframe and timing configuration ready for WAAPI or GSAP execution. */
export type IResolvedMotion = {
  readonly from: IMotionProps
  readonly to: IMotionProps
  readonly keyframes?: readonly IMotionProps[]
  readonly duration: number
  readonly delay: number
  readonly easing: string
}

/** Built-in motion preset catalog (fixed compile-time 5-entry table). */
export const MOTION_PRESETS: Readonly<Record<MotionPreset, IResolvedMotion>> = {
  fade: {
    from: { opacity: 0 },
    to: { opacity: 1 },
    duration: 240,
    delay: 0,
    easing: 'ease-out'
  },
  slideUp: {
    from: { opacity: 0, transform: 'translateY(16px)' },
    to: { opacity: 1, transform: 'translateY(0px)' },
    duration: 280,
    delay: 0,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
  },
  scale: {
    from: { opacity: 0, transform: 'scale(0.92)' },
    to: { opacity: 1, transform: 'scale(1)' },
    duration: 220,
    delay: 0,
    easing: 'cubic-bezier(0.22, 1, 0.36, 1)'
  },
  pop: {
    from: { transform: 'scale(0.95)' },
    to: { transform: 'scale(1.04)' },
    duration: 180,
    delay: 0,
    easing: 'cubic-bezier(0.34, 1.56, 0.64, 1)'
  },
  shake: {
    from: { transform: 'translateX(0px)' },
    to: { transform: 'translateX(0px)' },
    keyframes: [
      { transform: 'translateX(0px)' },
      { transform: 'translateX(-6px)' },
      { transform: 'translateX(6px)' },
      { transform: 'translateX(-4px)' },
      { transform: 'translateX(4px)' },
      { transform: 'translateX(0px)' }
    ],
    duration: 320,
    delay: 0,
    easing: 'ease-in-out'
  }
}

/** Returns `true` when the browser reports `(prefers-reduced-motion: reduce)`. */
export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Normalizes and validates `spec.trigger` into a deduplicated trigger list (defaults to
 * `['enter']`).
 */
export function normalizeTriggers(
  trigger?: MotionTrigger | readonly MotionTrigger[]
): readonly MotionTrigger[] {
  if (trigger === undefined) return [MotionTrigger.enter]
  /** Candidate trigger list before deduplication. */
  const raw = Array.isArray(trigger) ? trigger : [trigger]
  /** Deduplicated trigger list preserving declaration order. */
  const out: MotionTrigger[] = []
  /** Seen trigger guard for O(1) deduplication. */
  const seen = new Set<string>()
  for (const item of raw) {
    if (typeof item !== 'string' || !(item in MotionTrigger)) {
      throw createMotionError(
        MotionErrorCode.INVALID_TRIGGER,
        `unsupported motion trigger "${String(item)}"`
      )
    }
    if (!seen.has(item)) {
      seen.add(item)
      out.push(item as MotionTrigger)
    }
  }
  return out.length > 0 ? out : [MotionTrigger.enter]
}

/** Resolves a declarative `IMotionSpec` into concrete `from`/`to`/`keyframes` and timing defaults. */
export function resolveMotion(spec: IMotionSpec): IResolvedMotion {
  /**
   * Base preset configuration (defaults to `fade` when neither preset nor custom `from`/`to` is
   * given).
   */
  let base: IResolvedMotion
  if (spec.preset !== undefined) {
    if (!(spec.preset in MOTION_PRESETS)) {
      throw createMotionError(
        MotionErrorCode.INVALID_PRESET,
        `unknown motion preset "${String(spec.preset)}"`
      )
    }
    base = MOTION_PRESETS[spec.preset]
  } else if (spec.from !== undefined || spec.to !== undefined) {
    base = { from: {}, to: {}, duration: 240, delay: 0, easing: 'ease-out' }
  } else {
    base = MOTION_PRESETS.fade
  }

  /**
   * Whether the caller supplied explicit `from`/`to` overrides that supersede multi-step preset
   * keyframes.
   */
  const hasCustomEnds = spec.from !== undefined || spec.to !== undefined
  return {
    from: spec.from !== undefined ? { ...base.from, ...spec.from } : base.from,
    to: spec.to !== undefined ? { ...base.to, ...spec.to } : base.to,
    keyframes: hasCustomEnds ? undefined : base.keyframes,
    duration: spec.duration ?? base.duration,
    delay: spec.delay ?? base.delay,
    easing: spec.easing ?? base.easing
  }
}

/** Applies final style properties immediately onto `el.style` (used for `prefers-reduced-motion`). */
export function applyFinalStyles(el: HTMLElement, props: IMotionProps): void {
  for (const [key, value] of Object.entries(props)) {
    /** Stringified CSS value suitable for `CSSStyleDeclaration`. */
    const text = String(value)
    if (key.startsWith('--') || key.includes('-')) {
      el.style.setProperty(key, text)
    } else {
      ;(el.style as unknown as Record<string, string>)[key] = text
    }
  }
}

/** Marks mounted motion metadata attributes (`data-motion-engine`, `data-motion-triggers`) on `el`. */
export function markMotionMount(
  el: HTMLElement,
  engine: MotionEngine,
  triggers: readonly MotionTrigger[]
): void {
  el.dataset.motionEngine = engine
  el.dataset.motionTriggers = triggers.join(',')
}

/**
 * Records a deterministic animation execution marker (`data-motion-ran`, trigger, reduced flag) on
 * `el`.
 */
export function markMotionRun(
  el: HTMLElement,
  engine: MotionEngine,
  trigger: MotionTrigger,
  reduced: boolean
): void {
  /** Monotonic per-element animation run counter for deterministic browser assertions. */
  const prev = Number(el.dataset.motionRan ?? '0')
  /** Incremented run count. */
  const next = Number.isFinite(prev) ? prev + 1 : 1
  el.dataset.motionEngine = engine
  el.dataset.motionTrigger = trigger
  el.dataset.motionReduced = reduced ? 'true' : 'false'
  el.dataset.motionRan = String(next)
}
