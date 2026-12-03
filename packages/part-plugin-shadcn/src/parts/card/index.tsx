/**
 * Shared shadcn Card container part (`shadcn:card`). Metadata composes its header, title,
 * description and content from the `shadcn:card-*` parts.
 */
import type { ReactNode } from 'react'
import { Card } from '../../ui/card.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCard`. */
type IShadcnCardProps = {
  readonly size?: 'default' | 'sm'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCard',
  marker: 'attrs',
  container: true,
  props: {
    size: {
      type: 'string',
      options: ['default', 'sm'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        sm: { zh: '紧凑', en: 'Compact' }
      }
    },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '卡片', en: 'Card' },
    label: 'Card',
    description: {
      zh: '卡片容器；头部、标题、说明与内容由 shadcn:card-* 组合',
      en: 'Surface container; compose its header, title, description and content from shadcn:card-* parts.'
    },
    examples: [{ size: 'default', className: 'w-full', testId: 'shadcn-card' }, { size: 'sm' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Card surface around the parts metadata composes inside it. */
export function ShadcnCard(props: IShadcnCardProps) {
  return (
    <Card
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      size={props.size ?? 'default'}
      style={props.style}
      className={props.className}
    >
      {props.children}
    </Card>
  )
}
