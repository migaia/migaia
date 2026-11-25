/** Stable error domain owned by this code table; it names the chart parts. */
export const ERROR_SOURCE = 'part.chart'

/** The single declaration site for `part.chart` error codes. Code values are public API. */
export const PartChartErrorCode = {
  /**
   * A chart library failed to load, or creating or updating a chart instance threw. Reported once
   * with the original error on `cause`; that node shows its error state, other nodes are
   * unaffected.
   */
  chartFailed: 'CHART_FAILED',
  /**
   * A financial chart series has rows whose `time` is not strictly increasing. That series is not
   * rendered; the other series render. Sort the rows at the data source.
   */
  chartDataInvalid: 'CHART_DATA_INVALID'
} as const

/** Value union of every `part.chart` error code. */
export type IPartChartErrorCode = (typeof PartChartErrorCode)[keyof typeof PartChartErrorCode]
