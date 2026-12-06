import { httpRequest, type IResourceOpContext } from '@migaia/part-runtime'
import { defineResource } from '@migaia/part-host'
import { ADMIN_API } from '../helpers/admin-api.ts'

/** Raw dashboard analytics response served by `GET /dashboard`. */
type IRawDashboardPayload = {
  readonly warehouses: readonly string[]
  readonly revenueTrend: readonly {
    readonly date: string
    readonly revenue: number
    readonly orders: number
    readonly conversionRate: number
  }[]
  readonly categoryShare: readonly {
    readonly category: string
    readonly revenue: number
    readonly share: number
    readonly units: number
  }[]
  readonly priceHistory: readonly {
    readonly time: string
    readonly open: number
    readonly high: number
    readonly low: number
    readonly close: number
    readonly volume: number
  }[]
  readonly warehouseHeatmap: readonly {
    readonly warehouse: string
    readonly week: string
    readonly utilization: number
    readonly units: number
  }[]
  readonly liveTick: {
    readonly seq: number
    readonly timestamp: string
    readonly ordersPerMin: number
    readonly activeCarts: number
    readonly revenueToday: number
  }
}

/** Dashboard summary enriched with metadata-ready props for all 4 isolated chart plugins. */
export type IDashboardSummary = IRawDashboardPayload & {
  readonly echartsOption: Readonly<Record<string, unknown>>
  readonly rechartsData: readonly Readonly<Record<string, unknown>>[]
  readonly candles: readonly {
    readonly time: string
    readonly open: number
    readonly high: number
    readonly low: number
    readonly close: number
  }[]
  readonly vegaSpec: Readonly<Record<string, unknown>>
  readonly revenueTodayLabel: string
  readonly ordersPerMinLabel: string
  readonly activeCartsLabel: string
  readonly tickBadge: string
}

/** Builds the ECharts option object for the 30-day Revenue & Orders trend chart. */
function buildRevenueEchartsOption(
  trend: IRawDashboardPayload['revenueTrend']
): Readonly<Record<string, unknown>> {
  const dates: string[] = []
  const revenues: number[] = []
  const orders: number[] = []
  for (const row of trend) {
    dates.push(row.date.slice(5))
    revenues.push(row.revenue)
    orders.push(row.orders)
  }
  return {
    tooltip: { trigger: 'axis' },
    legend: { data: ['Revenue ($)', 'Orders'] },
    grid: { left: 48, right: 48, top: 36, bottom: 28 },
    xAxis: { type: 'category', data: dates },
    yAxis: [
      { type: 'value', name: 'USD' },
      { type: 'value', name: 'Orders' }
    ],
    series: [
      {
        name: 'Revenue ($)',
        type: 'line',
        smooth: true,
        areaStyle: { opacity: 0.16 },
        data: revenues
      },
      { name: 'Orders', type: 'bar', yAxisIndex: 1, data: orders }
    ]
  }
}

/** Builds the Vega-Lite spec for the Warehouse x Week stock utilization heatmap. */
function buildWarehouseVegaSpec(
  heatmap: IRawDashboardPayload['warehouseHeatmap']
): Readonly<Record<string, unknown>> {
  return {
    $schema: 'https://vega.github.io/schema/vega-lite/v5.json',
    width: 'container',
    height: 220,
    data: { values: heatmap },
    mark: 'rect',
    encoding: {
      x: { field: 'week', type: 'ordinal', title: 'Week' },
      y: { field: 'warehouse', type: 'nominal', title: 'Warehouse' },
      color: {
        field: 'utilization',
        type: 'quantitative',
        title: 'Utilization %',
        scale: { scheme: 'tealblues' }
      },
      tooltip: [
        { field: 'warehouse', type: 'nominal' },
        { field: 'week', type: 'ordinal' },
        { field: 'utilization', type: 'quantitative', title: 'Util %' },
        { field: 'units', type: 'quantitative', title: 'Units' }
      ]
    }
  }
}

/** Fetches live commerce analytics from `GET /dashboard` and shapes chart payloads. */
export async function fetchDashboardSummary(
  opCtx?: IResourceOpContext
): Promise<IDashboardSummary> {
  const res = await httpRequest<IRawDashboardPayload>(`${ADMIN_API}/dashboard`, {
    method: 'GET',
    signal: opCtx?.signal
  })
  const raw = res.data
  const rechartsData = raw.categoryShare.map((row) => ({
    name: row.category,
    revenue: row.revenue,
    units: row.units,
    sharePct: Math.round(row.share * 100)
  }))
  const candles = raw.priceHistory.map((row) => ({
    time: row.time,
    open: row.open,
    high: row.high,
    low: row.low,
    close: row.close
  }))
  return {
    ...raw,
    echartsOption: buildRevenueEchartsOption(raw.revenueTrend),
    rechartsData,
    candles,
    vegaSpec: buildWarehouseVegaSpec(raw.warehouseHeatmap),
    revenueTodayLabel: `$${raw.liveTick.revenueToday.toLocaleString('en-US')}`,
    ordersPerMinLabel: `${raw.liveTick.ordersPerMin} / min`,
    activeCartsLabel: `${raw.liveTick.activeCarts} active`,
    tickBadge: `Live tick #${raw.liveTick.seq}`
  }
}

/** No-op write trigger used to force tag `'dashboard'` invalidation on manual refresh. */
export async function refreshDashboardOp(): Promise<{ readonly refreshedAt: number }> {
  return { refreshedAt: Date.now() }
}

/** Ahooks `useRequest` dashboard resource (`emit: 'ahooks'`) backing live metrics and 4 charts. */
export default defineResource({
  emit: 'ahooks',
  operations: {
    summary: 'fetchDashboardSummary',
    refresh: 'refreshDashboardOp'
  },
  io: {
    summary: { input: 'list-query', output: 'dashboard-summary' },
    refresh: { input: 'list-query', output: 'dashboard-summary' }
  },
  reads: ['summary'],
  tags: {
    summary: ['dashboard']
  },
  invalidates: {
    refresh: ['summary']
  },
  invalidatesTags: {
    refresh: ['dashboard']
  }
})
