/**
 * Isolated Vega / Vega-Lite chart part (`chart-vega:chart`). Renders real Vega-Embed
 * (`vega-embed@7.4.0` + `vega@6.4.0` + `vega-lite@6.5.0`).
 */
import { useEffect, useRef } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { mountVegaController } from '../../controller.ts'

/** Props accepted by `VegaChart`. */
type IVegaChartProps = {
  readonly spec?: Readonly<Record<string, unknown>>
  readonly height?: number
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'draws the chart with the Vega-Embed library', kind: 'third-party' },
  examples: [
    {
      testId: 'vega-chart',
      height: 200,
      spec: {
        mark: 'bar',
        data: {
          values: [
            { name: 'Jan', value: 42 },
            { name: 'Feb', value: 68 }
          ]
        },
        encoding: {
          x: { field: 'name', type: 'nominal' },
          y: { field: 'value', type: 'quantitative' }
        }
      }
    }
  ],
  library: 'chart-vega',
  component: 'VegaChart',
  props: {
    spec: 'object',
    height: 'number',
    testId: 'string'
  },
  events: []
})

/** Vega / Vega-Lite chart component isolated inside the `chart-vega` plugin. */
export function VegaChart(props: IVegaChartProps) {
  /** Container div ref hosting the embedded Vega view. */
  const hostRef = useRef<HTMLDivElement | null>(null)
  /** Effective minimum height in CSS pixels. */
  const height = props.height ?? 320
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  useEffect(() => mountVegaController(hostRef.current, props.spec), [props.spec])

  return (
    <div
      ref={hostRef}
      {...(props.attrs as object)}
      {...testAttr}
      data-chart-engine="vega"
      data-chart-ready="false"
      className={props.className}
      style={{ width: '100%', minHeight: height, ...props.style }}
    />
  )
}
