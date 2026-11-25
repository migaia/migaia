/**
 * Motion layer emitter (`plugins/motion/emitter.ts`, browser R6): Plugin-owned `ILayerEmitter`
 * inspecting `node.motion`, importing `useWaapiMotion` by default or `useGsapMotion` ONLY when
 * `motion.engine === 'gsap'`, and attaching `motionRef` cleanly. Never imports `gsap` or
 * `runtime-gsap.ts` directly so codegen stays zero-dep and tree-shakeable.
 */
import { isBinding, type IPageNode } from '@migaia/part-host'
import {
  spec as moduleSpec,
  type ILayerEmitter,
  type INodeEmitState,
  type IPageEmitCtx
} from '@migaia/part-host/emit'
import {
  createMotionError,
  MOTION_PRESETS,
  MotionEngine,
  MotionErrorCode,
  normalizeTriggers,
  type IMotionSpec
} from './presets.ts'

/** Bare package specifier for the zero-dependency WAAPI motion runtime module. */
const RUNTIME_WAAPI = '@migaia/part-plugin-dom/motion/waapi'
/**
 * Bare package specifier for the opt-in GSAP motion runtime module (only referenced when `engine:
 * 'gsap'`).
 */
const RUNTIME_GSAP = '@migaia/part-plugin-dom/motion/gsap'

/** Extracts an optional `motion` layer spec from a page node without mutating framework types. */
function readMotionSpec(node: IPageNode): IMotionSpec | undefined {
  return (node as IPageNode & { readonly motion?: IMotionSpec }).motion
}

/** Validates engine, triggers, and preset name on `motion`, throwing coded `part.motion` errors. */
function validateMotionSpec(nodeId: string, motion: IMotionSpec): void {
  if (motion.engine !== undefined && !(motion.engine in MotionEngine)) {
    throw createMotionError(
      MotionErrorCode.INVALID_ENGINE,
      `node "${nodeId}" motion: unsupported engine "${String(motion.engine)}" (expected "waapi" or "gsap")`
    )
  }
  if (motion.preset !== undefined && !(motion.preset in MOTION_PRESETS)) {
    throw createMotionError(
      MotionErrorCode.INVALID_PRESET,
      `node "${nodeId}" motion: unknown preset "${String(motion.preset)}"`
    )
  }
  normalizeTriggers(motion.trigger)
}

/** Builds a serializable hoisted motion config excluding any dynamic `state` binding expression. */
function buildStaticMotionSpec(motion: IMotionSpec): Readonly<Record<string, unknown>> {
  /** Static properties hoisted to module top so the spec reference remains stable across renders. */
  const out: Record<string, unknown> = {}
  if (motion.trigger !== undefined) out.trigger = motion.trigger
  if (motion.preset !== undefined) out.preset = motion.preset
  if (motion.engine !== undefined) out.engine = motion.engine
  if (motion.duration !== undefined) out.duration = motion.duration
  if (motion.delay !== undefined) out.delay = motion.delay
  if (motion.easing !== undefined) out.easing = motion.easing
  if (motion.from !== undefined) out.from = motion.from
  if (motion.to !== undefined) out.to = motion.to
  if (motion.threshold !== undefined) out.threshold = motion.threshold
  if (motion.rootMargin !== undefined) out.rootMargin = motion.rootMargin
  return out
}

/**
 * Plugin-owned React `ILayerEmitter` for declarative `node.motion` animations. Emits
 * `useWaapiMotion` by default and `useGsapMotion` strictly when `motion.engine === 'gsap'`.
 */
export const motionLayerEmitter: ILayerEmitter = {
  name: 'motion',
  emit(ctx: IPageEmitCtx, state: INodeEmitState, node: IPageNode): void {
    /** Optional motion specification declared on this node. */
    const motion = readMotionSpec(node)
    if (motion === undefined) return
    validateMotionSpec(node.id, motion)

    ctx.imports.add('react', 'useRef')
    state.lines.push('  const motionRef = useRef<HTMLDivElement | null>(null)')

    /** Hoisted static motion configuration constant name. */
    const specVar = `MOTION_${state.name}`
    state.hoisted.push(
      `const ${specVar} = ${JSON.stringify(buildStaticMotionSpec(motion))} as const`
    )

    /** Optional 3rd argument expression driving the `'state'` trigger. */
    let stateArg: string | undefined
    if (motion.state !== undefined) {
      if (isBinding(motion.state) && ctx.emitBinding !== undefined) {
        state.lines.push(`  const motionState = ${ctx.emitBinding(state, motion.state)}`)
        stateArg = 'motionState'
      } else {
        stateArg = JSON.stringify(motion.state)
      }
    }

    /** True only when the node explicitly opts into the GSAP runtime engine. */
    const useGsap = motion.engine === MotionEngine.gsap
    /** Hook identifier imported from the selected motion runtime module. */
    const hookName = useGsap ? 'useGsapMotion' : 'useWaapiMotion'
    /** Target runtime module path resolved relative to the generated page file. */
    const runtimePath = useGsap ? RUNTIME_GSAP : RUNTIME_WAAPI
    ctx.imports.add(moduleSpec(ctx.file, runtimePath), hookName)

    state.lines.push(
      stateArg === undefined
        ? `  ${hookName}(motionRef, ${specVar})`
        : `  ${hookName}(motionRef, ${specVar}, ${stateArg})`
    )
  },
  wrapElement(
    _ctx: IPageEmitCtx,
    _state: INodeEmitState,
    node: IPageNode,
    _part,
    element: string
  ): string {
    if (readMotionSpec(node) === undefined) return element
    return `<div ref={motionRef}>${element}</div>`
  }
}
