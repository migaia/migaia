/**
 * Shadcn section title part (`shadcn:section-title`): the small uppercase heading of a
 * `shadcn:section`.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSectionTitle`. */
type IShadcnSectionTitleProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSectionTitle',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:section' }] },
    category: 'layout',
    title: { zh: '分区标题', en: 'Section title' },
    label: 'Section title',
    description: { zh: '分区的小号大写标题', en: 'Small uppercase heading of a section.' },
    examples: [
      {
        text: { zh: '详细信息', en: 'Details' },
        className: 'tracking-wide',
        testId: 'shadcn-section-title'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Heading showing `text`. */
export function ShadcnSectionTitle(props: IShadcnSectionTitleProps) {
  return (
    <h3
      data-slot="section-title"
      className={`text-[11px] font-semibold uppercase tracking-wider text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </h3>
  )
}
