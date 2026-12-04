/**
 * Shadcn accordion heading part (`shadcn:accordion-trigger`): the clickable heading that opens or
 * closes the enclosing `shadcn:accordion-item`.
 */
import { ChevronDown } from 'lucide-react'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnAccordionTrigger`. */
type IShadcnAccordionTriggerProps = {
  readonly text?: string
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Accordion trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnAccordionTrigger',
  props: { text: 'string', className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: {
      parents: [
        { part: 'shadcn:accordion', props: { defaultValue: 'faq' } },
        { part: 'shadcn:accordion-item', props: { value: 'faq' } }
      ]
    },
    category: 'disclosure',
    title: { zh: '手风琴标题', en: 'Accordion trigger' },
    label: 'Accordion trigger',
    description: {
      zh: '点击展开或收起所在分组的标题',
      en: 'Heading that opens or closes its section.'
    },
    examples: [
      {
        text: { zh: '概览', en: 'Overview' },
        className: 'py-2',
        testId: 'shadcn-accordion-trigger'
      }
    ],
    dropConstraints: { maxChildren: 0 }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix accordion header and trigger showing `text` and a turning chevron. */
export function ShadcnAccordionTrigger(props: IShadcnAccordionTriggerProps) {
  return (
    <AccordionPrimitive.Header className="flex">
      <AccordionPrimitive.Trigger
        data-slot="accordion-trigger"
        className={`flex flex-1 items-center justify-between py-3 text-left text-sm font-medium hover:underline [&[data-state=open]>svg]:rotate-180 ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.text}
        <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-150" />
      </AccordionPrimitive.Trigger>
    </AccordionPrimitive.Header>
  )
}
