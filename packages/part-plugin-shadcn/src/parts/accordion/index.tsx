/** Shared shadcn Accordion part (`shadcn:accordion`) backed by Radix Accordion. */
import type { ReactNode } from 'react'
import { ChevronDown } from 'lucide-react'
import * as AccordionPrimitive from '@radix-ui/react-accordion'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** One structured accordion item entry. */
type IAccordionItem = {
  readonly value: string
  readonly title: string
  readonly content?: string
}

/** Props accepted by `ShadcnAccordion`. */
type IShadcnAccordionProps = {
  readonly items?: readonly IAccordionItem[]
  readonly value?: string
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
    items: 'array',
    value: 'string',
    collapsible: 'boolean',
    testId: 'string'
  },
  events: ['change'],
  eventPayloads: { change: { type: 'string' } },
  editor: {
    category: 'disclosure',
    title: { zh: '手风琴', en: 'Accordion' },
    label: 'Accordion',
    description: {
      zh: '可折叠的手风琴分组面板',
      en: 'Vertically stacked disclosure sections backed by Radix Accordion.'
    },
    examples: [
      {
        collapsible: true,
        items: [
          {
            value: 'faq-1',
            title: { zh: '概览', en: 'Overview' },
            content: { zh: '展开查看详细说明。', en: 'Details here.' }
          }
        ]
      },
      { value: 'item-1', testId: 'shadcn-accordion' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Radix Accordion rendering collapsible sections and emitting active value on
 * `change`.
 */
export function ShadcnAccordion(props: IShadcnAccordionProps) {
  /** Configured accordion items. */
  const items = props.items ?? []
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <AccordionPrimitive.Root
      type="single"
      collapsible={props.collapsible !== false}
      value={props.value}
      onValueChange={(next) => props.onChange?.(next)}
      data-slot="accordion"
      className={`w-full divide-y rounded-lg border ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      {items.map((item) => (
        <AccordionPrimitive.Item key={item.value} value={item.value} className="px-3">
          <AccordionPrimitive.Header className="flex">
            <AccordionPrimitive.Trigger className="flex flex-1 items-center justify-between py-3 text-left text-sm font-medium hover:underline [&[data-state=open]>svg]:rotate-180">
              <span>{item.title}</span>
              <ChevronDown className="size-4 shrink-0 text-muted-foreground transition-transform duration-150" />
            </AccordionPrimitive.Trigger>
          </AccordionPrimitive.Header>
          <AccordionPrimitive.Content className="pb-3 text-sm text-muted-foreground">
            {item.content}
          </AccordionPrimitive.Content>
        </AccordionPrimitive.Item>
      ))}
      {props.children}
    </AccordionPrimitive.Root>
  )
}
