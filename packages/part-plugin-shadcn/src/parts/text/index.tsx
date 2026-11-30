/**
 * Shared typography part (`shadcn:text`) for headings, labels, body copy, muted hints, mono text,
 * and errors.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Allowed typography variants for `ShadcnText`. */
type ITextVariant = 'brand' | 'title' | 'subtitle' | 'muted' | 'mono' | 'label' | 'body' | 'error'

/** Props accepted by `ShadcnText`. */
type IShadcnTextProps = {
  readonly text?: string
  readonly prefix?: string
  readonly variant?: ITextVariant
  readonly testId?: string
} & IRootProps

/** Tailwind classes for each text typography variant. */
const VARIANT_CLASSES: Readonly<Record<ITextVariant, string>> = {
  brand: 'font-semibold tracking-tight text-sm whitespace-nowrap',
  title: 'text-lg font-semibold tracking-tight text-foreground',
  subtitle: 'text-sm font-medium text-muted-foreground',
  muted: 'text-xs text-muted-foreground',
  mono: 'font-mono text-xs text-muted-foreground',
  label: 'text-xs font-medium leading-none text-foreground',
  body: 'text-sm text-foreground',
  error: 'text-destructive font-mono text-xs'
}

export default definePart({
  library: 'shadcn',
  component: 'ShadcnText',
  props: {
    text: 'string',
    prefix: 'string',
    variant: {
      type: 'string',
      options: ['brand', 'title', 'subtitle', 'muted', 'mono', 'label', 'body', 'error']
    },
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'typography',
    title: { zh: '文本', en: 'Text' },
    label: 'Text',
    description: 'Styled typography span for headings, labels, body copy, and status errors.',
    examples: [{ text: 'Dashboard', variant: 'title' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared typography span rendering formatted text with an optional prefix. */
export function ShadcnText(props: IShadcnTextProps) {
  /** Combined display text with optional leading prefix. */
  const content = props.prefix ? `${props.prefix} ${props.text ?? ''}` : (props.text ?? '')
  if (!content) return null
  /** Resolved Tailwind class string for the selected typography variant. */
  const variantClass = VARIANT_CLASSES[props.variant ?? 'body'] ?? VARIANT_CLASSES.body
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <span
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={`${variantClass} ${props.className ?? ''}`}
    >
      {content}
    </span>
  )
}
