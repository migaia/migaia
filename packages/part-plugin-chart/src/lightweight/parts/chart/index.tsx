/**
 * Isolated Lightweight Charts candlestick part (`chart-lightweight:chart`). Renders financial OHLC
 * candles via `lightweight-charts@5.3.0` and exposes `data-candles-count`.
 */
import { useEffect, useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import {
  DEFAULT_CANDLES,
  mountLightweightController,
  type ICandleBar,
  type LightweightChartController
} from '../../controller.ts'

/** Props accepted by `LightweightChart`. */
type ILightweightChartProps = {
  readonly candles?: readonly ICandleBar[]
  readonly height?: number
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'draws the chart with the Lightweight Charts library', kind: 'third-party' },
  examples: [
    {
      testId: 'lightweight-chart',
      height: 200,
      candles: [
        { time: '2026-01-01', open: 100, high: 108, low: 98, close: 105 },
        { time: '2026-01-02', open: 105, high: 112, low: 103, close: 110 }
      ]
    }
  ],
  library: 'chart-lightweight',
  component: 'LightweightChart',
  props: {
    candles: 'array',
    height: 'number',
    testId: 'string'
  },
  events: []
})

/** Financial candlestick chart component isolated inside the `chart-lightweight` plugin. */
export function LightweightChart(props: ILightweightChartProps) {
  /** Container div ref hosting the Lightweight Charts canvas. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Active controller ref for live candle and height updates. */
  const controllerRef = useRef<LightweightChartController | null>(null)
  /** Effective OHLC candlestick dataset defaulting to built-in sample bars. */
  const candles = Array.isArray(props.candles) ? props.candles : DEFAULT_CANDLES
  /** Effective container height in CSS pixels. */
  const height = props.height ?? 320
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(() => mountLightweightController(hostRef.current, candles, height, controllerRef), [])

  useEffect(() => {
    controllerRef.current?.update(candles, height)
  }, [candles, height])

  return (
    <div
      ref={hostRef}
      {...(props.attrs as object)}
      {...testAttr}
      data-chart-engine="lightweight"
      data-chart-ready="false"
      data-candles-count={String(candles.length)}
      className={props.className}
      style={{ width: '100%', height, ...props.style }}
    />
  )
}
