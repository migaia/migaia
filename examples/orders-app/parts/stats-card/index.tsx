import { definePart, type IRootProps } from '@migaia/part-host'

/** Summary card showing order count and total revenue. */
export default definePart({
  component: 'StatsCard',
  escape: {
    reason: 'formats the order count and revenue summary line from the stats object',
    kind: 'primitive'
  },
  editor: {
    title: { zh: '订单统计卡片', en: 'Order Stats Card' },
    description: {
      zh: '汇总展示当前筛选条件下的订单笔数与总金额',
      en: 'Summary card displaying total order count and revenue'
    },
    category: { zh: '数据展示', en: 'Data Display' },
    examples: [
      {
        stats: { count: 128, total: 48200 },
        currency: { zh: '¥', en: '$' },
        countLabel: { zh: '笔订单', en: 'orders' }
      }
    ]
  },
  props: { stats: 'object', currency: 'string', countLabel: 'string' }
})

/** Two-figure summary card. */
export function StatsCard(
  props: {
    stats?: { count: number; total: number }
    currency?: string
    countLabel?: string
  } & IRootProps
) {
  /** Formatted total amount with thousands separators. */
  const formattedTotal = (props.stats?.total ?? 0).toLocaleString('en-US')
  /** Combined order count and optional localized unit label. */
  const summaryLine = props.countLabel
    ? `${props.stats?.count ?? 0} ${props.countLabel}`
    : String(props.stats?.count ?? 0)
  return (
    <section
      {...props.attrs}
      style={props.style}
      className="rounded-xl border bg-card px-4 py-3 text-card-foreground shadow-xs"
    >
      <p className="text-xs text-muted-foreground">{summaryLine}</p>
      <div className="mt-1 text-2xl font-semibold tabular-nums">
        {props.currency}
        {formattedTotal}
      </div>
    </section>
  )
}
