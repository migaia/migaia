/**
 * Shadcn popover content part (`shadcn:popover-content`): the floating panel of a popover, anchored
 * to its trigger on `side` with `align`.
 */
import type { ReactNode } from 'react'
import * as PopoverPrimitive from '@radix-ui/react-popover'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnPopoverContent`. */
type IShadcnPopoverContentProps = {
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  readonly align?: 'start' | 'center' | 'end'
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Popover content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnPopoverContent',
  marker: 'attrs',
  container: true,
  props: {
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    align: { type: 'string', options: ['start', 'center', 'end'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:popover', props: { open: true } }] },
    category: 'overlay',
    title: { zh: '弹出层内容', en: 'Popover content' },
    label: 'Popover content',
    description: { zh: '锚定在触发器旁的浮动面板', en: 'Floating panel anchored to the trigger.' },
    examples: [
      { side: 'bottom', align: 'start', className: 'w-64', testId: 'shadcn-popover-content' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Floating Radix Popover panel around the parts metadata composes inside it. */
export function ShadcnPopoverContent(props: IShadcnPopoverContentProps) {
  return (
    <PopoverPrimitive.Portal>
      <PopoverPrimitive.Content
        data-slot="popover-content"
        side={props.side ?? 'bottom'}
        align={props.align ?? 'start'}
        sideOffset={6}
        className={`z-50 w-72 rounded-lg border bg-popover p-3 text-popover-foreground shadow-md outline-none ${props.className ?? ''}`}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </PopoverPrimitive.Content>
    </PopoverPrimitive.Portal>
  )
}
