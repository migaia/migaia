/** Shared shadcn Card container part (`shadcn:card`) with optional title and description header. */
import type { ReactNode } from 'react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '../../ui/card.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnCard`. */
type IShadcnCardProps = {
  readonly title?: string
  readonly description?: string
  readonly size?: 'default' | 'sm'
  readonly contentClassName?: string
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
    title: 'string',
    description: 'string',
    size: {
      type: 'string',
      options: ['default', 'sm'],
      optionLabels: {
        default: { zh: '默认', en: 'Default' },
        sm: { zh: '紧凑', en: 'Compact' }
      }
    },
    contentClassName: 'string',
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '卡片', en: 'Card' },
    label: 'Card',
    description: {
      zh: '带标题与内容区域的结构化卡片容器',
      en: 'Surface container with optional header title, description, and body slot.'
    },
    examples: [
      {
        title: { zh: '概览摘要', en: 'Summary' },
        description: { zh: '关键指标', en: 'Key metrics' }
      },
      {
        size: 'default',
        contentClassName: 'contentClassName',
        className: 'w-full',
        testId: 'shadcn-card'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Card container rendering an optional title/description header and child content. */
export function ShadcnCard(props: IShadcnCardProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  /** Whether the card header block should be rendered. */
  const hasHeader = Boolean(props.title || props.description)

  return (
    <Card
      {...(props.attrs as object)}
      {...testAttr}
      size={props.size ?? 'default'}
      style={props.style}
      className={props.className}
    >
      {hasHeader ? (
        <CardHeader>
          {props.title ? <CardTitle>{props.title}</CardTitle> : null}
          {props.description ? <CardDescription>{props.description}</CardDescription> : null}
        </CardHeader>
      ) : null}
      <CardContent className={props.contentClassName}>{props.children}</CardContent>
    </Card>
  )
}
