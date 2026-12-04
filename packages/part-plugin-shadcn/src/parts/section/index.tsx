/**
 * Shadcn section part (`shadcn:section`): a titled panel region. Metadata composes a
 * `shadcn:section-header` or a bare `shadcn:section-title` above the body parts; a collapsible
 * section is a `shadcn:collapsible` composition instead.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { cn } from '../../lib/utils.ts'

/** Props accepted by `ShadcnSection`. */
type IShadcnSectionProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnSection',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    category: 'layout',
    title: { zh: '分区容器', en: 'Section' },
    label: 'Section',
    description: {
      zh: '组织页面模块的分区，标题和内容由组合的部件提供',
      en: 'Panel region whose heading and body come from composed parts.'
    },
    examples: [{ className: 'gap-2', testId: 'shadcn-section' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Column region stacking its composed heading and body. */
export function ShadcnSection(props: IShadcnSectionProps) {
  return (
    <section
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
      data-slot="section"
      style={props.style}
      className={cn('flex flex-col gap-1.5', props.className)}
    >
      {props.children}
    </section>
  )
}
