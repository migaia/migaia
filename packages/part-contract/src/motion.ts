import { isRecord } from './record.ts'
import { isDescriptorId } from './descriptor-id.ts'

/**
 * When a motion spec plays. Six fixed triggers: `enter` (node mounted), `exit` (before the node
 * unmounts), `hover`, `press`, `visible` (the node enters the viewport, via the `visible` event
 * source) and `state` (a bound value changes).
 */
export const MotionTrigger = {
  enter: 'enter',
  exit: 'exit',
  hover: 'hover',
  press: 'press',
  visible: 'visible',
  state: 'state'
} as const

/** One motion trigger name. */
export type MotionTrigger = keyof typeof MotionTrigger

/** One Web Animations keyframe: CSS property values plus `offset`, `easing` and `composite`. */
export type IMotionKeyframe = Readonly<Record<string, string | number>>

/**
 * One animation of a node. Either `preset` (a `motion-preset` definition id) or `keyframes`.
 * Durations and delays are milliseconds in `0..10000`. `stagger` delays each template row by its
 * row index times the value.
 */
export type IMotionSpec = {
  readonly preset?: string
  readonly keyframes?: readonly IMotionKeyframe[]
  readonly duration?: number
  readonly delay?: number
  readonly easing?: string
  readonly iterations?: number | 'infinite'
  readonly stagger?: number
}

/**
 * The `state` trigger: `bind` names the watched value; `values` picks a spec by the value's string
 * form, and the spec's own fields apply when no entry matches.
 */
export type IMotionStateSpec = IMotionSpec & {
  readonly bind: { readonly $state: string } | { readonly $derive: string }
  readonly values?: Readonly<Record<string, IMotionSpec>>
}

/** The `motion` facet of a node: one spec per trigger. */
export type IMotionFacet = {
  readonly enter?: IMotionSpec
  readonly exit?: IMotionSpec
  readonly hover?: IMotionSpec
  readonly press?: IMotionSpec
  readonly visible?: IMotionSpec
  readonly state?: IMotionStateSpec
}

/** One shape problem in a motion facet: path relative to the facet and the message key. */
export type IMotionProblem = { readonly path: string; readonly messageKey: string }

/** Message key of every motion shape problem. */
export const MOTION_SCHEMA_MESSAGE = 'motion.schema'

/** Keyframe keys that are not CSS properties but Web Animations keyframe options. */
const KEYFRAME_OPTIONS: ReadonlySet<string> = new Set(['offset', 'easing', 'composite'])
/** A CSS property in camelCase, or a custom property. */
const CSS_PROPERTY = /^(--[A-Za-z0-9-]+|[a-z][a-zA-Z]*)$/
/** Event handler attribute names (`onclick`), never CSS properties. */
const HANDLER_NAME = /^on[a-z]/
/** Upper bound of durations and delays in milliseconds. */
const MAX_TIME = 10000
/** Spec fields other than the timing fields; fixed size. */
const SPEC_KEYS: ReadonlySet<string> = new Set([
  'preset',
  'keyframes',
  'duration',
  'delay',
  'easing',
  'iterations',
  'stagger'
])
/** Extra fields of the `state` trigger; fixed size. */
const STATE_KEYS: ReadonlySet<string> = new Set(['bind', 'values'])

/** True for a keyframe key that is a CSS property or a keyframe option. */
export function isKeyframeKey(key: string): boolean {
  return KEYFRAME_OPTIONS.has(key) || (CSS_PROPERTY.test(key) && !HANDLER_NAME.test(key))
}

/** True for a number in `0..MAX_TIME`. */
function isTime(value: unknown): boolean {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_TIME
}

/** Problem in one keyframe list, or undefined. */
function keyframesProblem(keyframes: unknown, path: string): string | undefined {
  if (!Array.isArray(keyframes) || keyframes.length === 0) return path
  for (let position = 0; position < keyframes.length; position += 1) {
    /** One keyframe. */
    const frame: unknown = keyframes[position]
    if (!isRecord(frame)) return `${path}.${position}`
    for (const [key, value] of Object.entries(frame))
      if (!isKeyframeKey(key) || (typeof value !== 'string' && typeof value !== 'number'))
        return `${path}.${position}.${key}`
  }
  return undefined
}

/** Problem in the timing fields of a spec, or undefined. */
function timingProblem(spec: Readonly<Record<string, unknown>>, path: string): string | undefined {
  for (const key of ['duration', 'delay', 'stagger'])
    if (spec[key] !== undefined && !isTime(spec[key])) return `${path}.${key}`
  if (spec.easing !== undefined && typeof spec.easing !== 'string') return `${path}.easing`
  /** Iteration count. */
  const iterations = spec.iterations
  if (
    iterations !== undefined &&
    iterations !== 'infinite' &&
    !(typeof iterations === 'number' && Number.isFinite(iterations) && iterations > 0)
  )
    return `${path}.iterations`
  return undefined
}

/** Problem in one spec; `extra` lists additional allowed keys. Returns the failing path. */
function specProblem(
  spec: unknown,
  path: string,
  extra: ReadonlySet<string> | undefined
): string | undefined {
  if (!isRecord(spec)) return path
  for (const key of Object.keys(spec))
    if (!SPEC_KEYS.has(key) && extra?.has(key) !== true) return `${path}.${key}`
  /** Whether the spec names a preset or keyframes; exactly one is required. */
  const hasPreset = spec.preset !== undefined
  if (hasPreset === (spec.keyframes !== undefined) && extra === undefined) return path
  if (hasPreset && (typeof spec.preset !== 'string' || !isDescriptorId(spec.preset)))
    return `${path}.preset`
  if (spec.keyframes !== undefined) {
    /** Problem in the keyframes. */
    const problem = keyframesProblem(spec.keyframes, `${path}.keyframes`)
    if (problem !== undefined) return problem
  }
  return timingProblem(spec, path)
}

/** True for a `{ $state }` or `{ $derive }` binding object. */
function isBinding(value: unknown): boolean {
  return isRecord(value) && (typeof value.$state === 'string' || typeof value.$derive === 'string')
}

/** Problem in the `state` trigger, or undefined. */
function stateProblem(spec: unknown): string | undefined {
  /** Problem in the base fields. */
  const base = specProblem(spec, 'state', STATE_KEYS)
  if (base !== undefined) return base
  /** Validated record. */
  const record = spec as Readonly<Record<string, unknown>>
  if (!isBinding(record.bind)) return 'state.bind'
  if (record.values === undefined) {
    if (record.preset === undefined && record.keyframes === undefined) return 'state'
    return undefined
  }
  if (!isRecord(record.values)) return 'state.values'
  for (const [value, child] of Object.entries(record.values)) {
    /** Problem in one value's spec. */
    const problem = specProblem(child, `state.values.${value}`, undefined)
    if (problem !== undefined) return problem
  }
  return undefined
}

/**
 * Checks the shape of a `motion` facet and returns its problems (at most one per trigger, plus one
 * for each unknown trigger). Work is linear in the facet's size.
 */
export function checkMotionFacet(facet: unknown): readonly IMotionProblem[] {
  if (!isRecord(facet)) return [{ path: '', messageKey: MOTION_SCHEMA_MESSAGE }]
  /** Collected problems. */
  const problems: IMotionProblem[] = []
  for (const [trigger, spec] of Object.entries(facet)) {
    /** Problem path of this trigger. */
    const path = !Object.hasOwn(MotionTrigger, trigger)
      ? trigger
      : trigger === MotionTrigger.state
        ? stateProblem(spec)
        : specProblem(spec, trigger, undefined)
    if (path !== undefined) problems.push({ path, messageKey: MOTION_SCHEMA_MESSAGE })
  }
  return problems
}

/** Every preset reference in a motion facet, with its path relative to the facet. */
export function motionPresetRefs(
  facet: IMotionFacet
): readonly { readonly path: string; readonly id: string }[] {
  /** Collected references. */
  const refs: { readonly path: string; readonly id: string }[] = []
  for (const [trigger, spec] of Object.entries(facet) as [string, IMotionStateSpec][]) {
    if (typeof spec?.preset === 'string') refs.push({ path: `${trigger}.preset`, id: spec.preset })
    for (const [value, child] of Object.entries(spec?.values ?? {}))
      if (typeof child?.preset === 'string')
        refs.push({ path: `${trigger}.values.${value}.preset`, id: child.preset })
  }
  return refs
}
