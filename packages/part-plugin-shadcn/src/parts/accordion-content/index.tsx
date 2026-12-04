/**
 * Shadcn accordion body part (`shadcn:accordion-content`): shows the nodes metadata composes inside
 * it while the enclosing `shadcn:accordion-item` is open.
 */
import type { ReactNode } from 'react'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAccordionContent`. */
type IShadcnAccordionContentProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Accordion content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAccordionContent',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:accordion', props: { defaultValue: 'faq' } },
        { part: 'shadcn:accordion-item', props: { value: 'faq' } }
      ]
    },
    category: 'disclosure',
    title: { zh: '手风琴内容', en: 'Accordion content' },
    label: 'Accordion content',
    description: {
      zh: '所在分组展开时显示的内容',
      en: 'Body shown while its section is open.'
    },
    examples: [{ className: 'pb-2', testId: 'shadcn-accordion-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix accordion content around the nodes metadata composes. */
export function ShadcnAccordionContent(props: IShadcnAccordionContentProps) {
  return (
    <AccordionPrimitive.Content
      className={`pb-3 text-sm text-muted-foreground ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </AccordionPrimitive.Content>
  )
}
