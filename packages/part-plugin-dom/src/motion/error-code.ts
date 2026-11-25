/** Motion plugin error codes (`part.motion`). */
import type { ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the motion plugin. */
export const ERROR_SOURCE = 'part.motion' as const

/** Alias for `ERROR_SOURCE` kept for explicit motion domain references. */
export const MOTION_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by motion spec validation and emitter hooks. */
export const MotionErrorCode = {
  /** Motion spec requested an unsupported animation engine. */
  INVALID_ENGINE: 'INVALID_ENGINE',
  /** Motion spec declared an unsupported trigger name. */
  INVALID_TRIGGER: 'INVALID_TRIGGER',
  /** Motion spec referenced an unknown preset name. */
  INVALID_PRESET: 'INVALID_PRESET'
} as const

/** Union of all motion plugin error code strings. */
export type MotionErrorCode = keyof typeof MotionErrorCode

/** Constructs a coded native Error tagged with `ERROR_SOURCE` and `code`, retaining `cause`. */
export function createMotionError(
  code: MotionErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error preserving optional underlying cause chain. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: ERROR_SOURCE, code })
}
