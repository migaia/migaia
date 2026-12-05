import { definePart, type IRootProps } from '@migaia/part-host'

/**
 * Props accepted by `HeadingBox`, rendering a semantic heading with an explicit DOM `id` for
 * `aria-labelledby`.
 */
type IHeadingBoxProps = {
  readonly id?: string
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  component: 'HeadingBox',
  escape: {
    reason: 'a section heading with the DOM id that aria-labelledby targets',
    kind: 'primitive'
  },
  editor: {
    title: { zh: '分区标题', en: 'Section Heading' },
    description: {
      zh: '支持无障碍标题关联的语义化分区标题',
      en: 'Semantic section heading with accessible id binding'
    },
    category: { zh: '排版', en: 'Typography' },
    examples: [
      {
        id: 'fulfillment-heading',
        text: { zh: '今日履约概览', en: 'Today Fulfillment Overview' },
        testId: 'fulfillment-heading'
      }
    ]
  },
  props: {
    id: 'string',
    text: 'string',
    testId: 'string'
  },
  events: []
})

/** Accessible `<h2>` heading part forwarding `id` and `data-testid` for `aria-labelledby` targets. */
export function HeadingBox(props: IHeadingBoxProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <h2
      id={props.id}
      className={`text-base font-semibold tracking-tight text-foreground ${props.className ?? ''}`}
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
    >
      {props.text ?? ''}
    </h2>
  )
}
