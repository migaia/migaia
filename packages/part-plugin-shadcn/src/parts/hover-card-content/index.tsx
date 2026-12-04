/** Shadcn hover-card content part (`shadcn:hover-card-content`): the card shown on hover. */
import type { ReactNode } from 'react'
import * as HoverCardPrimitive from '@radix-ui/react-hover-card'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnHoverCardContent`. */
type IShadcnHoverCardContentProps = {
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix HoverCard content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnHoverCardContent',
  marker: 'attrs',
  container: true,
  props: {
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:hover-card', props: { defaultOpen: true } }] },
    category: 'overlay',
    title: { zh: '悬停卡片内容', en: 'Hover card content' },
    label: 'Hover card content',
    description: { zh: '悬停时显示的卡片面板', en: 'Card panel shown on hover.' },
    examples: [{ side: 'bottom', className: 'w-64', testId: 'shadcn-hover-card-content' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix HoverCard panel around the parts metadata composes inside it. */
export function ShadcnHoverCardContent(props: IShadcnHoverCardContentProps) {
  return (
    <HoverCardPrimitive.Portal>
      <HoverCardPrimitive.Content
        data-slot="hover-card-content"
        side={props.side ?? 'bottom'}
        sideOffset={6}
        className={`z-50 w-64 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </HoverCardPrimitive.Content>
    </HoverCardPrimitive.Portal>
  )
}
