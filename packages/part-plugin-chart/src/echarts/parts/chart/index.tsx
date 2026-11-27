/**
 * Isolated ECharts chart part (`chart-echarts:chart`). Renders real ECharts (`echarts@6.1.0`) with
 * responsive `ResizeObserver` and `chartClick` event.
 */
import { useEffect, useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { GraphicsChartGlow } from '@migaia/part-plugin-graphics'
import {
  mountEChartsController,
  type EChartsController,
  type IEChartsClickDetail
} from './controller.ts'

/** Props accepted by `EChartsChart`. */
type IEChartsChartProps = {
  readonly option?: Readonly<Record<string, unknown>>
  readonly title?: string
  readonly height?: number
  readonly highlightSeries?: number
  readonly seriesCount?: number
  readonly testId?: string
  readonly onChartClick?: (detail: IEChartsClickDetail) => void
} & IRootProps

export default definePart({
  library: 'chart-echarts',
  component: 'EChartsChart',
  props: {
    option: 'object',
    title: 'string',
    height: 'number',
    highlightSeries: 'number',
    seriesCount: 'number',
    testId: 'string'
  },
  events: ['chartClick']
})

/** Responsive ECharts chart component isolated inside the `chart-echarts` plugin. */
export function EChartsChart(props: IEChartsChartProps) {
  /** Container div ref hosting the ECharts instance. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Imperative controller ref updated on prop changes without recreating the chart. */
  const controllerRef = useRef<EChartsController | null>(null)
  /** Effective container height in CSS pixels. */
  const height = props.height ?? 320
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(
    () =>
      mountEChartsController(
        hostRef.current,
        { option: props.option, title: props.title, onChartClick: props.onChartClick },
        controllerRef
      ),
    []
  )

  useEffect(() => {
    controllerRef.current?.update({
      option: props.option,
      title: props.title,
      onChartClick: props.onChartClick
    })
  }, [props.option, props.title, props.onChartClick])

  return (
    <div style={{ position: 'relative', width: '100%', height, ...props.style }}>
      {props.highlightSeries !== undefined ? (
        <GraphicsChartGlow
          activeIndex={props.highlightSeries}
          count={props.seriesCount ?? 6}
          height={height}
          style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}
        />
      ) : null}
      <div
        ref={hostRef}
        {...(props.attrs as object)}
        {...testAttr}
        data-chart-engine="echarts"
        data-chart-ready="false"
        className={props.className}
        style={{ position: 'relative', width: '100%', height }}
      />
    </div>
  )
}
