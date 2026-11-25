import type { IMotionKeyframe } from './motion.ts'
import type { IDescriptor, IJsonSchema, IKindSchema } from './types.ts'

/** Name of the extension kind for motion presets; the dom plugin owns it. */
export const MOTION_PRESET_KIND_NAME = 'motion-preset'
/**
 * Name of the extension kind for event sources. The host's platform plugin registers the kind (no
 * DOM dependency), so plugins contribute event-source descriptors with or without the dom plugin.
 */
export const EVENT_SOURCE_KIND_NAME = 'event-source'

/** A named animation a node's motion spec references by `preset`. */
export type IMotionPresetDescriptor = IDescriptor & {
  readonly kind: typeof MOTION_PRESET_KIND_NAME
  readonly keyframes: readonly IMotionKeyframe[]
  readonly duration?: number
  readonly easing?: string
}

/**
 * An event that a runtime source (observer, timer, gesture) emits on a node. `event` is the name a
 * blueprint subscribes to under `events`; `options` describes the per-subscription options and
 * `detail` the event detail.
 */
export type IEventSourceDescriptor = IDescriptor & {
  readonly kind: typeof EVENT_SOURCE_KIND_NAME
  readonly event: string
  readonly detail?: IJsonSchema
  readonly options?: IJsonSchema
}

/** Kind schema of `motion-preset`: keyframes are required. */
export const MOTION_PRESET_KIND: IKindSchema = Object.freeze({ required: ['keyframes'] })
/** Kind schema of `event-source`: the event name is required. */
export const EVENT_SOURCE_KIND: IKindSchema = Object.freeze({ required: ['event'] })
