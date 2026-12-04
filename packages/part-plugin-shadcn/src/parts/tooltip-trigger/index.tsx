/**
 * Shadcn tooltip trigger part (`shadcn:tooltip-trigger`): makes the node metadata composes inside
 * it open the tooltip.
 */
import type { ReactNode } from 'react'
import * as TooltipPrimitive from '@radix-ui/react-tooltip'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'
import { TriggerSlot } from '../../ui/trigger-slot.tsx'

/** Props accepted by `ShadcnTooltipTrigger`. */
type IShadcnTooltipTriggerProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tooltip trigger', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnTooltipTrigger',
  marker: 'attrs',
  container: true,
  props: { className: 'string', testId: 'string' },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:tooltip' }] },
    category: 'overlay',
    title: { zh: '工具提示触发器', en: 'Tooltip trigger' },
    label: 'Tooltip trigger',
    description: { zh: '点击或悬停时打开工具提示的节点', en: 'Node that opens the tooltip.' },
    examples: [{ className: 'inline-flex', testId: 'shadcn-tooltip-trigger' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Makes the node metadata composes inside it open the tooltip. */
export function ShadcnTooltipTrigger(props: IShadcnTooltipTriggerProps) {
  return (
    <TooltipPrimitive.Trigger asChild>
      <TriggerSlot
        className={props.className}
        style={props.style}
        {...(props.attrs as object)}
        {...testIdAttr(props.testId)}
      >
        {props.children}
      </TriggerSlot>
    </TooltipPrimitive.Trigger>
  )
}
