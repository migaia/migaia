/** Shared shadcn Popover part (`shadcn:popover`) backed by Radix Popover. */
import type { ReactNode } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { Button } from '../../ui/button.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnPopover`. */
type IShadcnPopoverProps = {
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly triggerVariant?: 'default' | 'outline' | 'secondary' | 'ghost'
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  readonly align?: 'start' | 'center' | 'end'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Popover', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnPopover',
  container: true,
  props: {
    open: 'boolean',
    defaultOpen: 'boolean',
    triggerLabel: 'string',
    triggerVariant: { type: 'string', options: ['default', 'outline', 'secondary', 'ghost'] },
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    align: { type: 'string', options: ['start', 'center', 'end'] },
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '气泡弹窗', en: 'Popover' },
    label: 'Popover',
    description: {
      zh: '锚定于触发元素的轻量气泡浮层',
      en: 'Anchored floating popover panel backed by Radix Popover.'
    },
    examples: [
      { triggerLabel: { zh: '筛选', en: 'Filter' }, align: 'start' },
      {
        open: true,
        defaultOpen: true,
        triggerVariant: 'default',
        side: 'top',
        testId: 'shadcn-popover'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Popover displaying anchored child content when opened. */
export function ShadcnPopover(props: IShadcnPopoverProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <PopoverPrimitive.Root
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      <PopoverPrimitive.Trigger asChild>
        {props.trigger !== undefined ? (
          <TriggerSlot
            className={props.className}
            style={props.style}
            {...(props.attrs as object)}
            {...testAttr}
          >
            {props.trigger}
          </TriggerSlot>
        ) : (
          <Button
            variant={props.triggerVariant ?? 'outline'}
            className={props.className}
            style={props.style}
            {...(props.attrs as object)}
            {...testAttr}
          >
            {props.triggerLabel ?? 'Open'}
          </Button>
        )}
      </PopoverPrimitive.Trigger>
      <PopoverPrimitive.Portal>
        <PopoverPrimitive.Content
          data-slot="popover-content"
          side={props.side ?? 'bottom'}
          align={props.align ?? 'start'}
          sideOffset={6}
          className="z-50 w-72 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md outline-none"
        >
          {props.children}
        </PopoverPrimitive.Content>
      </PopoverPrimitive.Portal>
    </PopoverPrimitive.Root>
  )
}
