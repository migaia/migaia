/**
 * Browser-safe runtime entry for `@migaia/part-plugin-chart/echarts`: tree-shaken ECharts React
 * component (`EChartsPart`) with zero `@migaia/part-host` or `codegen.ts` imports.
 */
import { useEffect, useRef, type ReactNode } from 'react'

/** Props for `EChartsPart`. */
export type IEChartsPartProps = {
  readonly option?: Readonly<Record<string, unknown>>
  readonly data?: unknown
  readonly renderer?: 'canvas' | 'svg'
  readonly height?: number
  readonly onSelect?: (detail: { series: unknown; index: unknown; value: unknown }) => void
}

/** Real ECharts React component lazily loading `echarts` with automatic ResizeObserver sizing. */
export function EChartsPart({
  option,
  data,
  renderer = 'canvas',
  height = 320,
  onSelect
}: IEChartsPartProps): ReactNode {
  /** Container DOM element ref. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Latest select handler kept in ref to avoid re-initializing chart. */
  const selectRef = useRef(onSelect)
  selectRef.current = onSelect

  useEffect(() => {
    /** Mounted host element. */
    const el = hostRef.current
    if (!el) return undefined
    /** Cancellation flag for async dynamic import. */
    let cancelled = false
    /** Cleanup callback disposing chart and ResizeObserver. */
    let dispose: (() => void) | undefined

    void import('echarts').then((echarts) => {
      if (cancelled || !hostRef.current) return
      /** Live ECharts instance. */
      const chart = echarts.init(hostRef.current, undefined, { renderer })
      /** Merged option injecting `dataset.source` when `data` prop is provided. */
      const mergedOption =
        data === undefined ? (option ?? {}) : { ...option, dataset: { source: data } }
      chart.setOption(mergedOption as never, { notMerge: true })
      chart.on('click', (params: Record<string, unknown>) => {
        selectRef.current?.({
          series: params.seriesName,
          index: params.dataIndex,
          value: params.value
        })
      })
      /** Container ResizeObserver keeping chart canvas crisp. */
      const ro =
        typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(() => chart.resize())
      ro?.observe(hostRef.current)
      dispose = () => {
        ro?.disconnect()
        chart.dispose()
      }
    })

    return () => {
      cancelled = true
      dispose?.()
    }
  }, [option, data, renderer])

  return <div ref={hostRef} style={{ width: '100%', height }} />
}
