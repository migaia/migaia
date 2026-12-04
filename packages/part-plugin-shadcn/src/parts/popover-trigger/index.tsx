/**
 * Shadcn popover trigger part (`shadcn:popover-trigger`): makes the node metadata composes inside
 * it open the popover.
 */
import type { ReactNode } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnPopoverTrigger`. */
type IShadcnPopoverTriggerProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Popover trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnPopoverTrigger',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:popover' }] },
    category: 'overlay',
    title: { zh: '弹出层触发器', en: 'Popover trigger' },
    label: 'Popover trigger',
    description: { zh: '点击或悬停时打开弹出层的节点', en: 'Node that opens the popover.' },
    examples: [{ className: 'inline-flex', testId: 'shadcn-popover-trigger' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Makes the node metadata composes inside it open the popover. */
export function ShadcnPopoverTrigger(props: IShadcnPopoverTriggerProps) {
  return (
    <PopoverPrimitive.Trigger asChild>
      <TriggerSlot
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </PopoverPrimitive.Trigger>
  )
}
