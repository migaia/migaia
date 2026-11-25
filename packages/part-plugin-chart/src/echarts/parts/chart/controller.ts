/**
 * Imperative ECharts lifecycle controller (`EChartsController`) for `chart-echarts:chart`. Calls
 * `echarts.init(...)` directly, tracks container resizes via `ResizeObserver`, and forwards click
 * events without recreating the chart on option updates.
 */
import * as echarts from 'echarts'
import { reportEChartsError } from '../../error-code.ts'

/** Payload emitted by `chart-echarts:chart` on `chartClick`. */
export type IEChartsClickDetail = {
  readonly series: string | undefined
  readonly name: string | undefined
  readonly index: number | undefined
  readonly value: unknown
}

/** Reactive configuration passed to `EChartsController`. */
export type IEChartsControllerParams = {
  readonly option?: Readonly<Record<string, unknown>>
  readonly title?: string
  readonly onChartClick?: (detail: IEChartsClickDetail) => void
}

/** Default option rendered when no explicit `option` prop is provided. */
const DEFAULT_ECHARTS_OPTION: Readonly<Record<string, unknown>> = {
  tooltip: { trigger: 'axis' },
  xAxis: { type: 'category', data: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'] },
  yAxis: { type: 'value' },
  series: [{ name: 'Metric', type: 'bar', data: [120, 200, 150, 80, 170] }]
}

/** Merges optional `title` text onto an ECharts option object without mutating caller input. */
function resolveEChartsOption(
  option: Readonly<Record<string, unknown>> | undefined,
  title: string | undefined
): Record<string, unknown> {
  /** Base option falling back to the built-in sample chart. */
  const base: Record<string, unknown> = option ? { ...option } : { ...DEFAULT_ECHARTS_OPTION }
  if (title !== undefined && base.title === undefined) {
    base.title = { text: title }
  }
  return base
}

/**
 * Owns one live `echarts.ECharts` instance and its `ResizeObserver`. Keeps callbacks and option
 * updates outside React render closures.
 */
export class EChartsController {
  /** Mounted container div hosting the ECharts canvas/SVG. */
  readonly #host: HTMLDivElement
  /** Active ECharts instance, if initialization succeeded. */
  #chart: echarts.ECharts | null = null
  /** Active container ResizeObserver. */
  #observer: ResizeObserver | undefined
  /** Latest click handler supplied by React props. */
  #onChartClick: ((detail: IEChartsClickDetail) => void) | undefined
  /** True after disposal. */
  #disposed = false

  /** Creates a controller attached to `host` with initial click callback. */
  constructor(host: HTMLDivElement, onChartClick?: (detail: IEChartsClickDetail) => void) {
    this.#host = host
    this.#onChartClick = onChartClick
  }

  /** Initializes ECharts, applies the initial option, observes resize, and returns cleanup. */
  start(params: IEChartsControllerParams): () => void {
    this.#onChartClick = params.onChartClick
    try {
      /** Live ECharts instance bound to `#host`. */
      const chart = echarts.init(this.#host)
      this.#chart = chart
      chart.setOption(resolveEChartsOption(params.option, params.title), { notMerge: true })
      chart.on('click', (raw) => this.#handleClick(raw as Record<string, unknown>))
      if (typeof ResizeObserver !== 'undefined') {
        this.#observer = new ResizeObserver(() => this.#handleResize())
        this.#observer.observe(this.#host)
      }
      this.#host.dataset.chartReady = 'true'
    } catch (error) {
      reportEChartsError('CHART_FAILED', 'ECharts initialization failed', error)
    }
    return () => this.dispose()
  }

  /** Applies updated `option`, `title`, and `onChartClick` without tearing down the chart. */
  update(params: IEChartsControllerParams): void {
    this.#onChartClick = params.onChartClick
    if (this.#disposed || !this.#chart) return
    try {
      this.#chart.setOption(resolveEChartsOption(params.option, params.title), { notMerge: true })
    } catch (error) {
      reportEChartsError('CHART_FAILED', 'ECharts option update failed', error)
    }
  }

  /** Disconnects `ResizeObserver` and disposes the ECharts instance. */
  dispose(): void {
    if (this.#disposed) return
    this.#disposed = true
    this.#observer?.disconnect()
    this.#observer = undefined
    this.#chart?.dispose()
    this.#chart = null
  }

  /** Resizes the live chart instance when the container dimensions change. */
  #handleResize(): void {
    if (!this.#disposed) this.#chart?.resize()
  }

  /** Normalizes an ECharts click event payload and forwards it to `onChartClick`. */
  #handleClick(raw: Record<string, unknown>): void {
    this.#onChartClick?.({
      series: typeof raw.seriesName === 'string' ? raw.seriesName : undefined,
      name: typeof raw.name === 'string' ? raw.name : undefined,
      index: typeof raw.dataIndex === 'number' ? raw.dataIndex : undefined,
      value: raw.value
    })
  }
}

/** Mounts an `EChartsController` inside a React effect and stores it on `controllerRef`. */
export function mountEChartsController(
  host: HTMLDivElement | null,
  params: IEChartsControllerParams,
  controllerRef: { current: EChartsController | null }
): (() => void) | undefined {
  if (!host) return undefined
  /** Newly created ECharts controller bound to the mounted host div. */
  const controller = new EChartsController(host, params.onChartClick)
  controllerRef.current = controller
  return controller.start(params)
}
