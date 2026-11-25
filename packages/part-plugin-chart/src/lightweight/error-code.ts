/**
 * Isolated Lightweight Charts plugin error codes (`part.chart-lightweight`). Preserves native Error
 * identity and original `cause` across runtime error reporting.
 */
import { reportError, type ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the Lightweight Charts plugin. */
export const ERROR_SOURCE = 'part.chart-lightweight' as const
/** Alias for `ERROR_SOURCE`. */
export const LIGHTWEIGHT_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by `chart-lightweight:*`. */
export const LightweightErrorCode = {
  /** Creating or updating the Lightweight Charts instance threw. */
  CHART_FAILED: 'CHART_FAILED',
  /** Supplied candlestick rows were not in strictly increasing time order. */
  CHART_DATA_INVALID: 'CHART_DATA_INVALID'
} as const

/** Union of all Lightweight Charts plugin error code keys. */
export type LightweightErrorCode = keyof typeof LightweightErrorCode

/** Constructs and reports a coded Lightweight Charts error keeping the original failure on `cause`. */
export function reportLightweightError(
  code: LightweightErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const base = cause === undefined ? new Error(message) : new Error(message, { cause })
  /** Coded error tagged with domain source and semantic code. */
  const coded = Object.assign(base, {
    source: LIGHTWEIGHT_ERROR_SOURCE,
    code: LightweightErrorCode[code]
  })
  reportError(coded)
  return coded
}
