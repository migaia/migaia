/** Shadcn toast title part (`shadcn:toast-title`): the heading line of a `shadcn:toast`. */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnToastTitle`. */
type IShadcnToastTitleProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnToastTitle',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:toast' }] },
    category: 'feedback',
    title: { zh: '提示标题', en: 'Toast title' },
    label: 'Toast title',
    description: { zh: '提示的标题', en: 'Heading line of a toast.' },
    examples: [
      {
        text: { zh: '已保存', en: 'Saved' },
        className: 'text-base',
        testId: 'shadcn-toast-title'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Heading line showing `text`. */
export function ShadcnToastTitle(props: IShadcnToastTitleProps) {
  return (
    <div
      data-slot="toast-title"
      className={`text-sm font-semibold ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </div>
  )
}
