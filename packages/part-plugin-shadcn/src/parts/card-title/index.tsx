/** Shadcn card title part (`shadcn:card-title`): heading text of a card header. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CardTitle } from '../../ui/card.tsx'

/** Props accepted by `ShadcnCardTitle`. */
type IShadcnCardTitleProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCardTitle',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '卡片标题', en: 'Card title' },
    label: 'Card title',
    description: { zh: '卡片头部的标题文字', en: 'Heading text of a card header.' },
    examples: [
      {
        text: { zh: '概览摘要', en: 'Summary' },
        className: 'tracking-tight',
        testId: 'shadcn-card-title'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Heading text of a card header. */
export function ShadcnCardTitle(props: IShadcnCardTitleProps) {
  return (
    <CardTitle
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </CardTitle>
  )
}
