/**
 * Imperative Lightweight Charts lifecycle controller (`LightweightChartController`) for
 * `chart-lightweight:chart`. Calls `createChart(...)` + `CandlestickSeries` directly, validates
 * strictly increasing timestamps in O(n) without sorting, and tracks resize via `ResizeObserver`.
 */
import {
  CandlestickSeries,
  createChart,
  type CandlestickData,
  type IChartApi,
  type ISeriesApi,
  type Time
} from 'lightweight-charts'
import { reportLightweightError } from '../../error-code.ts'

/** One OHLC candlestick bar accepted by `chart-lightweight:chart`. */
export type ICandleBar = {
  readonly time: string | number
  readonly open: number
  readonly high: number
  readonly low: number
  readonly close: number
}

/** Default OHLC candlestick dataset rendered when no `candles` prop is supplied. */
export const DEFAULT_CANDLES: readonly ICandleBar[] = [
  { time: '2026-01-01', open: 100, high: 108, low: 98, close: 105 },
  { time: '2026-01-02', open: 105, high: 112, low: 103, close: 110 },
  { time: '2026-01-03', open: 110, high: 115, low: 104, close: 107 },
  { time: '2026-01-04', open: 107, high: 118, low: 106, close: 116 },
  { time: '2026-01-05', open: 116, high: 121, low: 112, close: 119 }
]

/** Converts a candle `time` value to a comparable numeric key in O(1). */
function timeSortKey(time: string | number): number {
  if (typeof time === 'number') return time
  /** Parsed epoch milliseconds for ISO date strings (`YYYY-MM-DD`). */
  const parsed = Date.parse(time)
  return Number.isNaN(parsed) ? Number.NEGATIVE_INFINITY : parsed
}

/** Verifies in O(n) that candle timestamps are strictly increasing without calling `.sort()`. */
function isStrictlyIncreasing(candles: readonly ICandleBar[]): boolean {
  /** Previous candle timestamp key for strict monotonicity check. */
  let prev = Number.NEGATIVE_INFINITY
  for (const bar of candles) {
    /** Current candle numeric timestamp key. */
    const key = timeSortKey(bar.time)
    if (key <= prev) return false
    prev = key
  }
  return true
}

/** Owns one live `lightweight-charts` `IChartApi`, its `CandlestickSeries`, and `ResizeObserver`. */
export class LightweightChartController {
  /** Mounted container div hosting the financial chart. */
  readonly #host: HTMLDivElement
  /** Active Lightweight Charts API instance. */
  #chart: IChartApi | null = null
  /** Active candlestick series handle. */
  #series: ISeriesApi<'Candlestick'> | null = null
  /** Active container ResizeObserver. */
  #observer: ResizeObserver | undefined
  /** True after disposal. */
  #disposed = false

  /** Creates a controller attached to `host`. */
  constructor(host: HTMLDivElement) {
    this.#host = host
  }

  /** Creates the chart and candlestick series, applies `candles`, observes resize, returns cleanup. */
  start(candles: readonly ICandleBar[], height: number): () => void {
    try {
      /** Live Lightweight Charts instance bound to `#host`. */
      const chart = createChart(this.#host, {
        width: this.#host.clientWidth || 640,
        height,
        layout: { background: { color: '#ffffff' }, textColor: '#0f172a' }
      })
      /** Candlestick series registered on the chart. */
      const series = chart.addSeries(CandlestickSeries, {
        upColor: '#16a34a',
        downColor: '#dc2626',
        borderVisible: false,
        wickUpColor: '#16a34a',
        wickDownColor: '#dc2626'
      })
      this.#chart = chart
      this.#series = series
      this.setCandles(candles)
      if (typeof ResizeObserver !== 'undefined') {
        this.#observer = new ResizeObserver(() => this.#handleResize())
        this.#observer.observe(this.#host)
      }
      this.#host.dataset.chartReady = 'true'
    } catch (error) {
      reportLightweightError('CHART_FAILED', 'Lightweight Charts initialization failed', error)
    }
    return () => this.dispose()
  }

  /** Updates candlestick bars and height live without recreating the chart instance. */
  update(candles: readonly ICandleBar[], height: number): void {
    if (this.#disposed || !this.#chart) return
    this.#chart.applyOptions({ height })
    this.setCandles(candles)
  }

  /** Validates timestamp monotonicity in O(n) and applies `candles` to the candlestick series. */
  setCandles(candles: readonly ICandleBar[]): void {
    if (this.#disposed || !this.#series || !this.#chart) return
    if (!isStrictlyIncreasing(candles)) {
      reportLightweightError(
        'CHART_DATA_INVALID',
        'Candlestick bars must have strictly increasing time values'
      )
      return
    }
    try {
      /** Mutable copy typed as Lightweight Charts `CandlestickData<Time>[]`. */
      const rows = candles.map((bar) => ({
        time: bar.time as Time,
        open: bar.open,
        high: bar.high,
        low: bar.low,
        close: bar.close
      })) as CandlestickData<Time>[]
      this.#series.setData(rows)
      this.#chart.timeScale().fitContent()
    } catch (error) {
      reportLightweightError('CHART_FAILED', 'Lightweight Charts setData failed', error)
    }
  }

  /** Disconnects `ResizeObserver` and removes the Lightweight Charts instance. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#observer?.disconnect()
    this.#observer = undefined
    this.#chart?.remove()
    this.#series = null
    this.#chart = null
  }

  /** Synchronizes chart width with container layout changes. */
  #handleResize(): void {
    if (this.#disposed || !this.#chart) return
    /** Current container width in CSS pixels. */
    const width = this.#host.clientWidth
    if (width > 0) this.#chart.applyOptions({ width })
  }
}

/** Mounts a `LightweightChartController` inside a React effect and stores it on `controllerRef`. */
export function mountLightweightController(
  host: HTMLDivElement | null,
  candles: readonly ICandleBar[],
  height: number,
  controllerRef: { current: LightweightChartController | null }
): (() => void) | undefined {
  if (!host) return undefined
  /** Newly created Lightweight Charts controller bound to `host`. */
  const controller = new LightweightChartController(host)
  controllerRef.current = controller
  return controller.start(candles, height)
}
