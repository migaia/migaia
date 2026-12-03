/** Shared shadcn HoverCard part (`shadcn:hover-card`) backed by Radix HoverCard. */
import type { ReactNode } from 'react'
import * as HoverCardPrimitive from '@radix-ui/react-hover-card'
import { definePart, type IRootProps } from '@migaia/part-host'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnHoverCard`. */
type IShadcnHoverCardProps = {
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly title?: string
  readonly description?: string
  readonly openDelay?: number
  readonly closeDelay?: number
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  readonly testId?: string
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix HoverCard', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnHoverCard',
  container: true,
  props: {
    triggerLabel: 'string',
    title: 'string',
    description: 'string',
    openDelay: 'number',
    closeDelay: 'number',
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    testId: 'string'
  },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '悬浮卡片', en: 'Hover Card' },
    label: 'Hover Card',
    description: {
      zh: '鼠标悬停时展示补充信息的悬浮卡片',
      en: 'Rich preview card revealed on hover or focus.'
    },
    examples: [
      {
        triggerLabel: { zh: '@天枢', en: '@tianshu' },
        title: { zh: '天枢', en: 'Tianshu' },
        description: { zh: '声明式界面研发平台', en: 'Declarative UI platform' }
      },
      { openDelay: 1, closeDelay: 1, side: 'top', testId: 'shadcn-hover-card' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix HoverCard showing rich contextual preview content on hover. */
export function ShadcnHoverCard(props: IShadcnHoverCardProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <HoverCardPrimitive.Root
      openDelay={props.openDelay ?? 200}
      closeDelay={props.closeDelay ?? 150}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      <HoverCardPrimitive.Trigger asChild>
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
          <button
            type="button"
            data-slot="hover-card-trigger"
            className={`inline-flex items-center text-sm font-medium underline-offset-4 hover:underline ${props.className ?? ''}`}
            style={props.style}
            {...(props.attrs as object)}
            {...testAttr}
          >
            {props.triggerLabel ?? 'Details'}
          </button>
        )}
      </HoverCardPrimitive.Trigger>
      <HoverCardPrimitive.Portal>
        <HoverCardPrimitive.Content
          data-slot="hover-card-content"
          side={props.side ?? 'bottom'}
          sideOffset={6}
          className="z-50 w-64 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md"
        >
          {props.title ? <div className="text-sm font-semibold">{props.title}</div> : null}
          {props.description ? (
            <p className="mt-1 text-xs text-muted-foreground">{props.description}</p>
          ) : null}
          {props.children}
        </HoverCardPrimitive.Content>
      </HoverCardPrimitive.Portal>
    </HoverCardPrimitive.Root>
  )
}
