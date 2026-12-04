/**
 * Shared shadcn HoverCard root part (`shadcn:hover-card`): opens its content while the pointer
 * rests on its trigger. Metadata composes `shadcn:hover-card-trigger` and `-content` inside it.
 */
import type { ReactNode } from 'react'
import * as HoverCardPrimitive from '@radix-ui/react-hover-card'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnHoverCard`. */
type IShadcnHoverCardProps = {
  readonly openDelay?: number
  readonly closeDelay?: number
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix HoverCard', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnHoverCard',
  container: true,
  props: { openDelay: 'number', closeDelay: 'number', open: 'boolean', defaultOpen: 'boolean' },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '悬停卡片', en: 'Hover card' },
    label: 'Hover card',
    description: {
      zh: '悬停时显示的卡片根节点；触发器与内容由 shadcn:hover-card-* 组合',
      en: 'Hover card root; compose its trigger and content from shadcn:hover-card-* parts.'
    },
    examples: [{ openDelay: 200, closeDelay: 150, open: false, defaultOpen: false }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix HoverCard root around the trigger and content parts metadata composes. */
export function ShadcnHoverCard(props: IShadcnHoverCardProps) {
  return (
    <HoverCardPrimitive.Root
      openDelay={props.openDelay ?? 200}
      closeDelay={props.closeDelay ?? 150}
      open={props.open}
      defaultOpen={props.defaultOpen}
      onOpenChange={(next) => props.onOpenChange?.(next)}
    >
      {props.children}
    </HoverCardPrimitive.Root>
  )
}
