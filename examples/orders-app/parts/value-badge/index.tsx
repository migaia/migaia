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
  if (value === null) return 'null'
  if (value === undefined) return 'undefined'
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
  props: {
    value: 'any',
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
