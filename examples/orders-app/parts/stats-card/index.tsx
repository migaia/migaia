import { Card, CardDescription, CardHeader, CardTitle } from '@migaia/part-plugin-shadcn/ui/card'
import { definePart, type IRootProps } from '@migaia/part-host'

/** Shadcn Card showing order count and total. */
export default definePart({
  component: 'StatsCard',
  props: { stats: 'object', currency: 'string' }
})

/** Two-figure summary card. */
export function StatsCard(
  props: { stats?: { count: number; total: number }; currency?: string } & IRootProps
) {
  return (
    <Card {...props.attrs} style={props.style} size="sm">
      <CardHeader>
        <CardDescription>{props.stats?.count ?? 0} orders</CardDescription>
        <CardTitle className="text-2xl tabular-nums">
          {props.currency}
          {props.stats?.total ?? 0}
        </CardTitle>
      </CardHeader>
    </Card>
  )
}
