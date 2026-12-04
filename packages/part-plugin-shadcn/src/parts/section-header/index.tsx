/**
 * Shadcn section header part (`shadcn:section-header`): the row above a `shadcn:section` body that
 * spreads a `shadcn:section-title` and a `shadcn:section-badge` apart.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnSectionHeader`. */
type IShadcnSectionHeaderProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSectionHeader',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:section' }] },
    category: 'layout',
    title: { zh: '分区标题栏', en: 'Section header' },
    label: 'Section header',
    description: {
      zh: '分区顶部的一行，放标题和徽标',
      en: 'Row above a section body holding its title and badge.'
    },
    examples: [{ className: 'pb-1', testId: 'shadcn-section-header' }],
    dropConstraints: { accepts: ['shadcn:section-title', 'shadcn:section-badge'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Row spreading the title and badge apart. */
export function ShadcnSectionHeader(props: IShadcnSectionHeaderProps) {
  return (
    <div
      data-slot="section-header"
      className={`flex items-center justify-between gap-2 ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </div>
  )
}
