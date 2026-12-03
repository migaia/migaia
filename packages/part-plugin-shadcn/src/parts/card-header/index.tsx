/**
 * Shadcn card header part (`shadcn:card-header`): top area of a card that holds its title and
 * description.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CardHeader } from '../../ui/card.tsx'

/** Props accepted by `ShadcnCardHeader`. */
type IShadcnCardHeaderProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCardHeader',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '卡片头部', en: 'Card header' },
    label: 'Card header',
    description: {
      zh: '卡片顶部放置标题与说明的区域',
      en: 'Top area of a card that holds its title and description.'
    },
    examples: [{ className: 'gap-1', testId: 'shadcn-card-header' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Top area of a card that holds its title and description. */
export function ShadcnCardHeader(props: IShadcnCardHeaderProps) {
  return (
    <CardHeader
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </CardHeader>
  )
}
