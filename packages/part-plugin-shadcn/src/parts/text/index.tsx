/**
 * Shared typography part (`shadcn:text`) for headings, labels, body copy, muted hints, mono text,
 * and errors.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { ownEntry, type IShadcnPartInput } from '../../helpers.ts'
import { cn } from '../../lib/utils.ts'

/** Allowed typography variants for `ShadcnText`. */
type ITextVariant =
  | 'brand'
  | 'title'
  | 'subtitle'
  | 'muted'
  | 'mono'
  | 'label'
  | 'body'
  | 'error'
  | 'inherit'

/** Allowed explicit typography size overrides for `ShadcnText`. */
type ITextSize = 'xs' | 'sm' | 'base' | 'lg' | 'xl' | '2xl' | '3xl'

/** Props accepted by `ShadcnText`. */
type IShadcnTextProps = {
  readonly text?: string
  readonly prefix?: string
  readonly variant?: ITextVariant
  readonly size?: ITextSize
  readonly testId?: string
} & IRootProps

/** Tailwind classes for each text typography variant (base size applied when `size` is omitted). */
const VARIANT_BASE_CLASSES: Readonly<Record<ITextVariant, string>> = {
  brand: 'font-semibold tracking-tight whitespace-nowrap',
  title: 'font-semibold tracking-tight text-foreground',
  subtitle: 'font-medium text-muted-foreground',
  muted: 'text-muted-foreground',
  mono: 'font-mono text-muted-foreground',
  label: 'font-medium leading-none text-foreground',
  body: 'text-foreground',
  error: 'text-destructive font-mono',
  inherit: ''
}

/** Default size token for each typography variant when `size` prop is omitted. */
const VARIANT_DEFAULT_SIZE: Readonly<Record<ITextVariant, ITextSize | undefined>> = {
  brand: 'sm',
  title: 'lg',
  subtitle: 'sm',
  muted: 'xs',
  mono: 'xs',
  label: 'xs',
  body: 'sm',
  error: 'xs',
  inherit: undefined
}

/** Tailwind font-size utility class per explicit `size` token. */
const SIZE_CLASSES: Readonly<Record<ITextSize, string>> = {
  xs: 'text-xs',
  sm: 'text-sm',
  base: 'text-base',
  lg: 'text-lg',
  xl: 'text-xl',
  '2xl': 'text-2xl',
  '3xl': 'text-3xl'
}

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnText',
  marker: 'attrs',
  props: {
    text: 'string',
    prefix: 'string',
    variant: {
      type: 'string',
      options: ['brand', 'title', 'subtitle', 'muted', 'mono', 'label', 'body', 'error', 'inherit']
    },
    size: {
      type: 'string',
      options: ['xs', 'sm', 'base', 'lg', 'xl', '2xl', '3xl']
    },
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'typography',
    title: { zh: '文本', en: 'Text' },
    label: 'Text',
    description: {
      zh: '支持标题、正文与辅助样式的排版文本',
      en: 'Styled typography span for headings, labels, body copy, and status errors.'
    },
    examples: [
      { text: { zh: '工作台概览', en: 'Dashboard' }, variant: 'title' },
      { prefix: '#', size: 'xs', testId: 'shadcn-text' }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared typography span rendering formatted text with an optional prefix. */
export function ShadcnText(props: IShadcnTextProps) {
  /** Bound text as shown; a number bound from a store field (a count of 0) is shown as is. */
  const text = props.text === undefined || props.text === null ? '' : String(props.text)
  /** Combined display text with optional leading prefix. */
  const content = props.prefix ? `${props.prefix} ${text}` : text
  if (content === '') return null
  /** Resolved typography variant key. */
  const variant: ITextVariant =
    ownEntry(VARIANT_BASE_CLASSES, props.variant) !== undefined
      ? (props.variant as ITextVariant)
      : 'body'
  /** Resolved size token (explicit `size` prop takes precedence over variant default). */
  const sizeKey: ITextSize | undefined =
    ownEntry(SIZE_CLASSES, props.size) !== undefined
      ? (props.size as ITextSize)
      : VARIANT_DEFAULT_SIZE[variant]
  /** Resolved Tailwind class string for the selected typography variant and size. */
  const variantClass = `${sizeKey === undefined ? '' : SIZE_CLASSES[sizeKey]} ${VARIANT_BASE_CLASSES[variant]}`
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined

  return (
    <span
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={cn(variantClass, props.className)}
    >
      {content}
    </span>
  )
}
