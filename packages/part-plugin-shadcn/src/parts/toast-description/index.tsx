/** Shadcn toast description part (`shadcn:toast-description`): the detail line of a `shadcn:toast`. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnToastDescription`. */
type IShadcnToastDescriptionProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnToastDescription',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:toast' }] },
    category: 'feedback',
    title: { zh: '提示说明', en: 'Toast description' },
    label: 'Toast description',
    description: { zh: '提示的说明文字', en: 'Detail line of a toast.' },
    examples: [
      {
        text: { zh: '更改已保存。', en: 'Changes stored.' },
        className: 'opacity-80',
        testId: 'shadcn-toast-description'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Detail line showing `text`. */
export function ShadcnToastDescription(props: IShadcnToastDescriptionProps) {
  return (
    <div
      data-slot="toast-description"
      className={`text-xs opacity-90 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </div>
  )
}
