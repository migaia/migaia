/**
 * Motion plugin barrel (`@migaia/part-plugin-dom/motion`). Note: `useGsapMotion` is intentionally
 * excluded from this barrel and exported solely via `@migaia/part-plugin-dom/motion/gsap` so
 * WAAPI-only apps never bundle GSAP.
 */
export { motionLayerEmitter } from './emitter.ts'
export {
  createMotionError,
  ERROR_SOURCE,
  MOTION_ERROR_SOURCE,
  MotionErrorCode
} from './error-code.ts'
export { default, motionPlugin } from './plugin.ts'
export {
  MOTION_PRESETS,
  MotionEngine,
  MotionPreset,
  MotionTrigger,
  normalizeTriggers,
  prefersReducedMotion,
  resolveMotion,
  type IMotionProps,
  type IMotionSpec,
  type IResolvedMotion
} from './presets.ts'
export { useWaapiMotion } from './runtime-waapi.ts'
