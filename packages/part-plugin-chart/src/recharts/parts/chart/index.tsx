/**
 * Isolated Recharts chart part (`chart-recharts:chart`). Renders real `recharts@3.11.0`
 * (`ResponsiveContainer`, `AreaChart`/`BarChart`/`LineChart`, `XAxis`, `YAxis`, `Tooltip`, and
 * `Area`/`Bar`/`Line`) in its own isolated plugin folder.
 */
import type { ReactElement } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Supported Recharts chart visualization kinds. */
type IRechartsKind = 'area' | 'bar' | 'line'

/** Props accepted by `RechartsChart`. */
type IRechartsChartProps = {
  readonly data?: readonly Record<string, unknown>[]
  readonly seriesKey?: string
  readonly xKey?: string
  readonly kind?: IRechartsKind
  readonly height?: number
  readonly testId?: string
} & IRootProps

/** Default dataset rendered when no explicit `data` prop is provided. */
const DEFAULT_DATA: readonly Record<string, unknown>[] = [
  { name: 'Jan', value: 42 },
  { name: 'Feb', value: 68 },
  { name: 'Mar', value: 54 },
  { name: 'Apr', value: 89 },
  { name: 'May', value: 76 }
]

/** Builds the concrete Recharts chart element (`AreaChart`, `BarChart`, or `LineChart`). */
function buildChartElement(
  kind: IRechartsKind,
  rows: Record<string, unknown>[],
  xKey: string,
  seriesKey: string
): ReactElement {
  if (kind === 'bar') {
    return (
      <BarChart data={rows}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey={xKey} />
        <YAxis />
        <Tooltip />
        <Bar dataKey={seriesKey} fill="#2563eb" isAnimationActive={false} />
      </BarChart>
    )
  }
  if (kind === 'line') {
    return (
      <LineChart data={rows}>
        <CartesianGrid strokeDasharray="3 3" />
        <XAxis dataKey={xKey} />
        <YAxis />
        <Tooltip />
        <Line
          type="monotone"
          dataKey={seriesKey}
          stroke="#2563eb"
          strokeWidth={2}
          isAnimationActive={false}
        />
      </LineChart>
    )
  }
  return (
    <AreaChart data={rows}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey={xKey} />
      <YAxis />
      <Tooltip />
      <Area
        type="monotone"
        dataKey={seriesKey}
        stroke="#2563eb"
        fill="rgba(37, 99, 235, 0.2)"
        isAnimationActive={false}
      />
    </AreaChart>
  )
}

export default definePart({
  library: 'chart-recharts',
  component: 'RechartsChart',
  props: {
    data: 'array',
    seriesKey: 'string',
    xKey: 'string',
    kind: { type: 'string', options: ['area', 'bar', 'line'] },
    height: 'number',
    testId: 'string'
  },
  events: []
})

/** Responsive Recharts chart component isolated inside the `chart-recharts` plugin. */
export function RechartsChart(props: IRechartsChartProps) {
  /** Mutable row copy expected by Recharts data prop. */
  const rows = [...(Array.isArray(props.data) ? props.data : DEFAULT_DATA)]
  /** Key used for the primary numeric series. */
  const seriesKey = props.seriesKey ?? 'value'
  /** Key used for the horizontal X-axis labels. */
  const xKey = props.xKey ?? 'name'
  /** Selected chart geometry (`area`, `bar`, or `line`). */
  const kind: IRechartsKind = props.kind ?? 'area'
  /** Effective container height in CSS pixels. */
  const height = props.height ?? 320
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <div
      {...(props.attrs as object)}
      {...testAttr}
      data-chart-engine="recharts"
      data-chart-ready="true"
      data-points-count={String(rows.length)}
      className={props.className}
      style={{ width: '100%', height, ...props.style }}
    >
      <ResponsiveContainer width="100%" height={height} minWidth={0}>
        {buildChartElement(kind, rows, xKey, seriesKey)}
      </ResponsiveContainer>
    </div>
  )
}
