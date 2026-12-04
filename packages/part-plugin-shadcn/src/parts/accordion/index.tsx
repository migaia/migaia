/**
 * Shared shadcn Accordion root part (`shadcn:accordion`) backed by Radix Accordion: holds the open
 * section value. Metadata composes one `shadcn:accordion-item` per section inside it.
 */
import type { ReactNode } from 'react'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAccordion`. */
type IShadcnAccordionProps = {
  readonly value?: string
  readonly defaultValue?: string
  readonly collapsible?: boolean
  readonly testId?: string
  readonly children?: ReactNode
  readonly onChange?: (value: string) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Accordion', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAccordion',
  container: true,
  props: {
    value: 'string',
    defaultValue: 'string',
    collapsible: 'boolean',
    className: 'string',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'disclosure',
    title: { zh: '手风琴', en: 'Accordion' },
    label: 'Accordion',
    description: {
      zh: '手风琴根节点；每个分组由 shadcn:accordion-item 组合',
      en: 'Accordion root; compose one shadcn:accordion-item per section.'
    },
    examples: [
      {
        value: 'faq',
        defaultValue: 'faq',
        collapsible: true,
        className: 'max-w-md',
        testId: 'shadcn-accordion'
      }
    ],
    dropConstraints: { accepts: ['shadcn:accordion-item'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix accordion that reports the open section value on `change`. */
export function ShadcnAccordion(props: IShadcnAccordionProps) {
  return (
    <AccordionPrimitive.Root
      type="single"
      collapsible={props.collapsible !== false}
      value={props.value}
      defaultValue={props.defaultValue}
      onValueChange={(next) => props.onChange?.(next)}
      data-slot="accordion"
      className={`w-full divide-y rounded-lg border ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.children}
    </AccordionPrimitive.Root>
  )
}
