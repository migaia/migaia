/**
 * Isolated Vega-Lite plugin error codes (`part.chart-vega`). Preserves native Error identity and
 * original `cause` across runtime error reporting.
 */
import { reportError, type ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the Vega chart plugin. */
export const ERROR_SOURCE = 'part.chart-vega' as const
/** Alias for `ERROR_SOURCE`. */
export const VEGA_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by `chart-vega:*`. */
export const VegaErrorCode = {
  /** Embedding or rendering the Vega/Vega-Lite specification threw. */
  CHART_FAILED: 'CHART_FAILED'
} as const

/** Union of all Vega plugin error code keys. */
export type VegaErrorCode = keyof typeof VegaErrorCode

/** Constructs and reports a coded Vega error keeping the original failure on `cause`. */
export function reportVegaError(
  code: VegaErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const base = cause === undefined ? new Error(message) : new Error(message, { cause })
  /** Coded error tagged with domain source and semantic code. */
  const coded = Object.assign(base, { source: VEGA_ERROR_SOURCE, code: VegaErrorCode[code] })
  reportError(coded)
  return coded
}
