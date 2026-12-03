/** Shadcn card description part (`shadcn:card-description`): supporting text under a card title. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { CardDescription } from '../../ui/card.tsx'

/** Props accepted by `ShadcnCardDescription`. */
type IShadcnCardDescriptionProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnCardDescription',
  marker: 'attrs',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '卡片说明', en: 'Card description' },
    label: 'Card description',
    description: { zh: '卡片头部标题下的说明文字', en: 'Supporting text under a card title.' },
    examples: [
      {
        text: { zh: '关键指标', en: 'Key metrics' },
        className: 'text-xs',
        testId: 'shadcn-card-description'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Supporting text under a card title. */
export function ShadcnCardDescription(props: IShadcnCardDescriptionProps) {
  return (
    <CardDescription
      className={props.className}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </CardDescription>
  )
}
