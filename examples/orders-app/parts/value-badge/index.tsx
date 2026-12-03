import { Badge } from '@migaia/part-plugin-shadcn/ui/badge'
import { definePart, type IRootProps } from '@migaia/part-host'

/**
 * Props accepted by `ValueBadge`, rendering arbitrary values (`unknown`, `null`, objects, booleans)
 * safely.
 */
type IValueBadgeProps = {
  readonly value?: unknown
  readonly prefix?: string
  readonly variant?: 'default' | 'secondary' | 'destructive' | 'outline'
  readonly testId?: string
} & IRootProps

/**
 * Formats any runtime value deterministically for badge display (`null` -> `'null'`, objects ->
 * JSON).
 */
function formatValue(value: unknown): string {
  if (value === null || value === undefined) return '—'
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

export default definePart({
  component: 'ValueBadge',
  editor: {
    title: { zh: '数值状态徽章', en: 'Value Badge' },
    description: {
      zh: '以紧凑徽章形式展示订单金额、数量或状态值',
      en: 'Compact badge rendering a formatted metric or status value'
    },
    category: { zh: '数据展示', en: 'Data Display' },
    examples: [
      {
        prefix: { zh: '已支付', en: 'Paid' },
        value: { zh: '¥48,200', en: '$48,200' },
        variant: 'secondary'
      }
    ]
  },
  props: {
    value: { type: 'any', reason: 'Displays arbitrary formatted metric or status values' },
    prefix: 'string',
    variant: { type: 'string', options: ['default', 'secondary', 'destructive', 'outline'] },
    testId: 'string'
  },
  events: []
})

/** Badge part rendering arbitrary store/route values (including `null`, booleans, and JSON objects). */
export function ValueBadge(props: IValueBadgeProps) {
  /** Formatted string representation of `props.value`. */
  const formatted = formatValue(props.value)
  /** Combined badge label with optional prefix. */
  const content = props.prefix ? `${props.prefix} ${formatted}` : formatted
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <Badge
      variant={props.variant ?? 'secondary'}
      className={props.className}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {content}
    </Badge>
  )
}
