/**
 * Shared shadcn Popover root part (`shadcn:popover`): holds the open state of a Radix Popover.
 * Metadata composes `shadcn:popover-trigger` and `shadcn:popover-content` inside it.
 */
import type { ReactNode } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnPopover`. */
type IShadcnPopoverProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Popover', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnPopover',
  container: true,
  props: { open: 'boolean', defaultOpen: 'boolean' },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '弹出层', en: 'Popover' },
    label: 'Popover',
    description: {
      zh: '弹出层根节点；触发器与内容由 shadcn:popover-* 组合',
      en: 'Popover root; compose its trigger and content from shadcn:popover-* parts.'
    },
    examples: [{ defaultOpen: false }, { open: true }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Popover root around the trigger and content parts metadata composes. */
export function ShadcnPopover(props: IShadcnPopoverProps) {
  return (
    <PopoverPrimitive.Root
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.children}
    </PopoverPrimitive.Root>
  )
}
