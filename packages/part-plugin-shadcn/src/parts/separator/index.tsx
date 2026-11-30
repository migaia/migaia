/** Shared shadcn Separator part (`shadcn:separator`) dividing adjacent layout regions. */
import { Separator } from '../../ui/separator.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSeparator`. */
type IShadcnSeparatorProps = {
  readonly orientation?: 'horizontal' | 'vertical'
  readonly decorative?: boolean
  readonly testId?: string
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'ShadcnSeparator',
  props: {
    orientation: { type: 'string', options: ['horizontal', 'vertical'] },
    decorative: 'boolean',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '分割线', en: 'Separator' },
    label: 'Separator',
    description: {
      zh: '分隔内容区域的水平或垂直分割线',
      en: 'Horizontal or vertical visual divider between adjacent sections.'
    },
    examples: [{ orientation: 'horizontal' }],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn horizontal or vertical divider line. */
export function ShadcnSeparator(props: IShadcnSeparatorProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <Separator
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className}
      orientation={props.orientation ?? 'horizontal'}
      decorative={props.decorative ?? true}
    />
  )
}
