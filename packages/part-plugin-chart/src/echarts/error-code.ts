/**
 * Isolated ECharts plugin error codes (`part.chart-echarts`). Preserves native Error identity and
 * original `cause` across runtime error reporting.
 */
import { reportError, type ICodedError } from '@migaia/part-runtime'

/** Registered error-domain name for the ECharts chart plugin. */
export const ERROR_SOURCE = 'part.chart-echarts' as const
/** Alias for `ERROR_SOURCE`. */
export const ECHARTS_ERROR_SOURCE = ERROR_SOURCE

/** Semantic error codes emitted by `chart-echarts:*`. */
export const EChartsErrorCode = {
  /** Initializing or updating the ECharts instance threw. */
  CHART_FAILED: 'CHART_FAILED'
} as const

/** Union of all ECharts plugin error code keys. */
export type EChartsErrorCode = keyof typeof EChartsErrorCode

/** Constructs and reports a coded ECharts error keeping the original failure on `cause`. */
export function reportEChartsError(
  code: EChartsErrorCode,
  message: string,
  cause?: unknown
): ICodedError {
  /** Native Error instance with optional cause chain preserved. */
  const base = cause === undefined ? new Error(message) : new Error(message, { cause })
  /** Coded error tagged with domain source and semantic code. */
  const coded = Object.assign(base, { source: ECHARTS_ERROR_SOURCE, code: EChartsErrorCode[code] })
  reportError(coded)
  return coded
}
