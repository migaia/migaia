/**
 * Graphics plugin error codes (`part.graphics`): shader compilation/link failures, WebGL context
 * unavailability or loss, 2D draw exceptions, and Three.js lazy load failures.
 */
import { reportError, type ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the graphics plugin. */
export const ERROR_SOURCE = 'part.graphics' as const
/** Alias for `ERROR_SOURCE`. */
export const GRAPHICS_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by `graphics:*` parts. */
export const GraphicsErrorCode = {
  /** Fragment or vertex shader failed to compile or link. */
  SHADER_FAILED: 'GRAPHICS_SHADER_FAILED',
  /** Browser denied or could not allocate a WebGL/WebGL2 context. */
  CONTEXT_UNAVAILABLE: 'GRAPHICS_CONTEXT_UNAVAILABLE',
  /** Active WebGL rendering context was lost. */
  CONTEXT_LOST: 'GRAPHICS_CONTEXT_LOST',
  /** Frame rendering threw an unexpected exception. */
  DRAW_FAILED: 'GRAPHICS_DRAW_FAILED',
  /** Lazy loading or initializing Three.js failed. */
  THREE_LOAD_FAILED: 'GRAPHICS_THREE_LOAD_FAILED',
  /**
   * `graphics:three-scene` received a `mesh` it cannot render (e.g. a legacy scan format); thrown
   * during render so the nearest node `boundary` shows its fallback. Pick a supported mesh to
   * recover.
   */
  UNSUPPORTED_MESH: 'GRAPHICS_UNSUPPORTED_MESH'
} as const

/** Union of all graphics plugin error code keys. */
export type GraphicsErrorCode = keyof typeof GraphicsErrorCode

/**
 * Creates a coded native Error tagged with `GRAPHICS_ERROR_SOURCE` and the semantic code value,
 * preserving the original failure on `cause`.
 */
export function createGraphicsError(
  code: GraphicsErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  return Object.assign(error, { source: GRAPHICS_ERROR_SOURCE, code: GraphicsErrorCode[code] })
}

/** Creates and reports a coded graphics error through the core runtime error channel. */
export function reportGraphicsError(
  code: GraphicsErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Coded error reported to listeners and returned to caller. */
  const coded = createGraphicsError(code, message, cause)
  reportError(coded)
  return coded
}
