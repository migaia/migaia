/**
 * Shadcn hover card trigger part (`shadcn:hover-card-trigger`): makes the node metadata composes
 * inside it open the hover card.
 */
import type { ReactNode } from 'react'
import * as HoverCardPrimitive from '@radix-ui/react-hover-card'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnHoverCardTrigger`. */
type IShadcnHoverCardTriggerProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix HoverCard trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnHoverCardTrigger',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:hover-card' }] },
    category: 'overlay',
    title: { zh: '悬停卡片触发器', en: 'Hover card trigger' },
    label: 'Hover card trigger',
    description: { zh: '点击或悬停时打开悬停卡片的节点', en: 'Node that opens the hover card.' },
    examples: [{ className: 'inline-flex', testId: 'shadcn-hover-card-trigger' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Makes the node metadata composes inside it open the hover card. */
export function ShadcnHoverCardTrigger(props: IShadcnHoverCardTriggerProps) {
  return (
    <HoverCardPrimitive.Trigger asChild>
      <TriggerSlot
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </HoverCardPrimitive.Trigger>
  )
}
