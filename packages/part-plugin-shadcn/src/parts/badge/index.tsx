/** Shared shadcn Badge part (`shadcn:badge`) displaying short status labels or metadata pills. */
import { Badge } from '../../ui/badge.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Allowed shadcn badge visual variants. */
type IBadgeVariant = 'default' | 'secondary' | 'destructive' | 'outline' | 'ghost' | 'link'

/** Props accepted by `ShadcnBadge`. */
type IShadcnBadgeProps = {
  readonly text?: string
  readonly prefix?: string
  readonly variant?: IBadgeVariant
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnBadge',
  marker: 'attrs',
  props: {
    text: 'string',
    prefix: 'string',
    variant: {
      type: 'string',
      options: ['default', 'secondary', 'destructive', 'outline', 'ghost', 'link'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        secondary: { zh: '次要', en: 'Secondary' },
        destructive: { zh: '危险', en: 'Destructive' },
        outline: { zh: '描边', en: 'Outline' },
        ghost: { zh: '幽灵', en: 'Ghost' },
        link: { zh: '链接', en: 'Link' }
      }
    },
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '徽章', en: 'Badge' },
    label: 'Badge',
    description: { zh: '用于状态标记与标签展示的徽章', en: 'Compact status pill or metadata tag.' },
    examples: [
      { text: { zh: '运行中', en: 'Active' }, variant: 'secondary' },
      { prefix: 'prefix', testId: 'shadcn-badge' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Badge pill displaying `text` with optional `prefix` and `variant`. */
export function ShadcnBadge(props: IShadcnBadgeProps) {
  /** Combined display label with optional leading prefix. */
  const content = props.prefix ? `${props.prefix} ${props.text ?? ''}` : (props.text ?? '')
  if (!content) return null
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <Badge
      variant={props.variant ?? 'default'}
      className={props.className}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {content}
    </Badge>
  )
}
