/**
 * Shadcn accordion section part (`shadcn:accordion-item`): one section of the enclosing
 * `shadcn:accordion`, open while the accordion value equals its `value`. Metadata composes its
 * trigger and content parts inside it.
 */
import type { ReactNode } from 'react'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAccordionItem`. */
type IShadcnAccordionItemProps = {
  readonly value?: string
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Accordion item', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAccordionItem',
  container: true,
  props: { value: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:accordion', props: { defaultValue: 'faq' } }] },
    category: 'disclosure',
    title: { zh: '手风琴分组', en: 'Accordion section' },
    label: 'Accordion section',
    description: {
      zh: '手风琴中的一个分组，内含触发器与内容',
      en: 'One section; holds its trigger and content parts.'
    },
    examples: [{ value: 'faq', className: 'px-3', testId: 'shadcn-accordion-item' }],
    dropConstraints: { accepts: ['shadcn:accordion-trigger', 'shadcn:accordion-content'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix accordion item around the trigger and content metadata composes. */
export function ShadcnAccordionItem(props: IShadcnAccordionItemProps) {
  return (
    <AccordionPrimitive.Item
      value={props.value ?? ''}
      className={props.className ?? 'px-3'}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </AccordionPrimitive.Item>
  )
}
