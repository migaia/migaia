/**
 * Browser-safe runtime entry for `@migaia/part-plugin-chart/lightweight`: tree-shaken Lightweight
 * Charts financial candlestick / OHLC / line / volume React component (`FinancialChartPart`) with
 * zero `@migaia/part-host` or `codegen.ts` imports.
 */
import { useEffect, useRef, type ReactNode } from 'react'

/** One series specification for `FinancialChartPart`. */
export type IFinancialSeriesSpec = {
  readonly type: 'candlestick' | 'line' | 'area' | 'histogram' | 'bar'
  readonly data: readonly Record<string, unknown>[]
  readonly options?: Readonly<Record<string, unknown>>
}

/** Props for `FinancialChartPart`. */
export type IFinancialChartPartProps = {
  readonly series?: readonly IFinancialSeriesSpec[]
  readonly data?: readonly Record<string, unknown>[]
  readonly options?: Readonly<Record<string, unknown>>
  readonly height?: number
  readonly onCrosshairMove?: (detail: unknown) => void
  readonly onVisibleRangeChange?: (detail: unknown) => void
}

/** Real Lightweight Charts React component for financial K-line / candlestick / volume views. */
export function FinancialChartPart({
  series,
  data,
  options,
  height = 360,
  onCrosshairMove,
  onVisibleRangeChange
}: IFinancialChartPartProps): ReactNode {
  /** Container DOM element ref. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Latest crosshair callback. */
  const crosshairRef = useRef(onCrosshairMove)
  crosshairRef.current = onCrosshairMove
  /** Latest visible range callback. */
  const rangeRef = useRef(onVisibleRangeChange)
  rangeRef.current = onVisibleRangeChange

  useEffect(() => {
    /** Mounted container element. */
    const el = hostRef.current
    if (!el) return undefined
    /** Cancellation guard for async import. */
    let cancelled = false
    /** Cleanup callback disposing chart and ResizeObserver. */
    let dispose: (() => void) | undefined

    void import('lightweight-charts').then((lc) => {
      if (cancelled || !hostRef.current) return
      /** Live Lightweight Charts instance. */
      const chart = lc.createChart(hostRef.current, {
        width: hostRef.current.clientWidth || 640,
        height,
        ...options
      })
      /** Resolved series list (explicit `series` or default candlestick from `data`). */
      const specs: readonly IFinancialSeriesSpec[] =
        series ?? (data ? [{ type: 'candlestick', data }] : [])
      for (const spec of specs) {
        /** Series definition class from `lightweight-charts` v5. */
        const def =
          spec.type === 'line'
            ? lc.LineSeries
            : spec.type === 'area'
              ? lc.AreaSeries
              : spec.type === 'histogram'
                ? lc.HistogramSeries
                : spec.type === 'bar'
                  ? lc.BarSeries
                  : lc.CandlestickSeries
        /** Added series handle. */
        const handle = chart.addSeries(def, spec.options as never)
        handle.setData(spec.data as never)
      }
      chart.subscribeCrosshairMove((param) => crosshairRef.current?.(param))
      chart.timeScale().subscribeVisibleTimeRangeChange((range) => rangeRef.current?.(range))
      /** Container ResizeObserver keeping width synchronized. */
      const ro =
        typeof ResizeObserver === 'undefined'
          ? undefined
          : new ResizeObserver(() => {
              if (hostRef.current) chart.applyOptions({ width: hostRef.current.clientWidth })
            })
      ro?.observe(hostRef.current)
      dispose = () => {
        ro?.disconnect()
        chart.remove()
      }
    })

    return () => {
      cancelled = true
      dispose?.()
    }
  }, [series, data, options, height])

  return <div ref={hostRef} style={{ width: '100%', height }} />
}
