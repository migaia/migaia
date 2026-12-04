/**
 * Shadcn section badge part (`shadcn:section-badge`): a small count pill beside a
 * `shadcn:section-title`.
 */
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSectionBadge`. */
type IShadcnSectionBadgeProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSectionBadge',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:section' }] },
    category: 'layout',
    title: { zh: '分区徽标', en: 'Section badge' },
    label: 'Section badge',
    description: { zh: '标题旁的小计数标记', en: 'Small count pill beside a section title.' },
    examples: [
      {
        text: { zh: '3', en: '3' },
        className: 'font-semibold',
        testId: 'shadcn-section-badge'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Pill showing `text`. */
export function ShadcnSectionBadge(props: IShadcnSectionBadgeProps) {
  return (
    <span
      data-slot="section-badge"
      className={`rounded-full bg-secondary px-1.5 py-0.5 font-mono text-[10px] font-medium text-secondary-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </span>
  )
}
