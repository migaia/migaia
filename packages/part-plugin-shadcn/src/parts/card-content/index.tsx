/** Shadcn card content part (`shadcn:card-content`): body area of a card. */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CardContent } from '../../ui/card.tsx'

/** Props accepted by `ShadcnCardContent`. */
type IShadcnCardContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCardContent',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '卡片内容', en: 'Card content' },
    label: 'Card content',
    description: { zh: '卡片的主体内容区域', en: 'Body area of a card.' },
    examples: [{ className: 'flex flex-col gap-2', testId: 'shadcn-card-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Body area of a card. */
export function ShadcnCardContent(props: IShadcnCardContentProps) {
  return (
    <CardContent
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </CardContent>
  )
}
