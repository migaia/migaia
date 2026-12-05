/**
 * Recharts chart part (`chart-recharts:chart`): an area, bar or line chart drawn by `recharts`
 * inside its own plugin folder.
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

/** Stroke shared by the line and area series. */
const STROKE = { type: 'monotone', stroke: '#2563eb', isAnimationActive: false } as const

/** Recharts series element of `kind` drawing the `seriesKey` values. */
function buildSeries(kind: IRechartsKind, seriesKey: string): ReactElement {
  if (kind === 'bar') return <Bar dataKey={seriesKey} fill="#2563eb" isAnimationActive={false} />
  if (kind === 'line') return <Line {...STROKE} dataKey={seriesKey} strokeWidth={2} />
  return <Area {...STROKE} dataKey={seriesKey} fill="rgba(37, 99, 235, 0.2)" />
}

/** Builds the concrete Recharts chart element (`AreaChart`, `BarChart`, or `LineChart`). */
function buildChartElement(
  kind: IRechartsKind,
  rows: Record<string, unknown>[],
  xKey: string,
  seriesKey: string
): ReactElement {
  /** Chart root matching `kind`; every kind shares the grid, axes and tooltip. */
  const Root = kind === 'bar' ? BarChart : kind === 'line' ? LineChart : AreaChart
  return (
    <Root data={rows}>
      <CartesianGrid strokeDasharray="3 3" />
      <XAxis dataKey={xKey} />
      <YAxis />
      <Tooltip />
      {buildSeries(kind, seriesKey)}
    </Root>
  )
}

export default definePart({
  escape: { reason: 'draws the chart with the Recharts library', kind: 'third-party' },
  examples: [
    {
      testId: 'recharts-chart',
      kind: 'bar',
      height: 200,
      xKey: 'name',
      seriesKey: 'value',
      data: [
        { name: 'Jan', value: 42 },
        { name: 'Feb', value: 68 }
      ]
    }
  ],
  library: 'chart-recharts',
  component: 'RechartsChart',
  editor: {
    title: { zh: '图表', en: 'Chart' },
    description: { zh: '面积图、柱状图或折线图', en: 'Area, bar or line chart' },
    category: { zh: '数据', en: 'Data' }
  },
  props: {
    data: 'array',
    seriesKey: 'string',
    xKey: 'string',
    kind: {
      type: 'string',
      options: ['area', 'bar', 'line'],
      optionLabels: {
        area: { zh: '面积图', en: 'Area' },
        bar: { zh: '柱状图', en: 'Bar' },
        line: { zh: '折线图', en: 'Line' }
      }
    },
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
