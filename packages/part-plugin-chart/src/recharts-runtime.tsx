/**
 * Browser-safe runtime entry for `@migaia/part-plugin-chart/recharts`: tree-shaken Recharts React
 * components with zero `@migaia/part-host` or `codegen.ts` imports.
 */
import type { ReactNode } from 'react'
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ComposedChart,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'

/** Props for `RechartsContainerPart`. */
export type IRechartsContainerProps = {
  readonly kind?: 'line' | 'bar' | 'area' | 'composed'
  readonly data?: readonly Record<string, unknown>[]
  readonly height?: number
  readonly children?: ReactNode
}

/** Responsive Recharts container selecting LineChart / BarChart / AreaChart / ComposedChart. */
export function RechartsContainerPart({
  kind = 'line',
  data = [],
  height = 320,
  children
}: IRechartsContainerProps): ReactNode {
  /** Chart element matching `kind`. */
  const chart =
    kind === 'bar' ? (
      <BarChart data={[...data]}>{children}</BarChart>
    ) : kind === 'area' ? (
      <AreaChart data={[...data]}>{children}</AreaChart>
    ) : kind === 'composed' ? (
      <ComposedChart data={[...data]}>{children}</ComposedChart>
    ) : (
      <LineChart data={[...data]}>{children}</LineChart>
    )
  return (
    <div style={{ width: '100%', height }}>
      <ResponsiveContainer width="100%" height="100%">
        {chart}
      </ResponsiveContainer>
    </div>
  )
}

/** Line series child part. */
export function RcLinePart(props: {
  readonly dataKey: string
  readonly stroke?: string
}): ReactNode {
  return <Line dataKey={props.dataKey} stroke={props.stroke ?? '#2563eb'} />
}

/** Bar series child part. */
export function RcBarPart(props: { readonly dataKey: string; readonly fill?: string }): ReactNode {
  return <Bar dataKey={props.dataKey} fill={props.fill ?? '#2563eb'} />
}

/** Area series child part. */
export function RcAreaPart(props: {
  readonly dataKey: string
  readonly stroke?: string
  readonly fill?: string
}): ReactNode {
  return (
    <Area
      dataKey={props.dataKey}
      stroke={props.stroke ?? '#2563eb'}
      fill={props.fill ?? 'rgba(37,99,235,0.2)'}
    />
  )
}

/** XAxis child part. */
export function RcXAxisPart(props: { readonly dataKey?: string }): ReactNode {
  return <XAxis dataKey={props.dataKey} />
}

/** YAxis child part. */
export function RcYAxisPart(): ReactNode {
  return <YAxis />
}

/** Tooltip child part. */
export function RcTooltipPart(): ReactNode {
  return <Tooltip />
}

/** Legend child part. */
export function RcLegendPart(): ReactNode {
  return <Legend />
}

/** CartesianGrid child part. */
export function RcGridPart(props: { readonly strokeDasharray?: string }): ReactNode {
  return <CartesianGrid strokeDasharray={props.strokeDasharray ?? '3 3'} />
}
