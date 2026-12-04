/**
 * Shared shadcn Tooltip root part (`shadcn:tooltip`): shows its content after the pointer rests on
 * its trigger for `delayDuration` ms. Metadata composes `shadcn:tooltip-trigger` and `-content`.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { Tooltip, TooltipProvider } from '../../ui/tooltip.tsx'

/** Props accepted by `ShadcnTooltip`. */
type IShadcnTooltipProps = {
  readonly delayDuration?: number
  readonly open?: boolean
  readonly defaultOpen?: boolean
  readonly children?: ReactNode
  readonly onOpenChange?: (open: boolean) => void
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tooltip', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnTooltip',
  container: true,
  props: { delayDuration: 'number', open: 'boolean', defaultOpen: 'boolean' },
  events: ['openChange'],
  eventPayloads: { openChange: { type: 'boolean' } },
  editor: {
    category: 'overlay',
    title: { zh: '工具提示', en: 'Tooltip' },
    label: 'Tooltip',
    description: {
      zh: '悬停提示根节点；触发器与内容由 shadcn:tooltip-* 组合',
      en: 'Tooltip root; compose its trigger and content from shadcn:tooltip-* parts.'
    },
    examples: [{ delayDuration: 300, open: false, defaultOpen: false }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Radix Tooltip root and provider around the trigger and content parts. */
export function ShadcnTooltip(props: IShadcnTooltipProps) {
  return (
    <TooltipProvider delayDuration={props.delayDuration ?? 300}>
      <Tooltip
        open={props.open}
        defaultOpen={props.defaultOpen}
        onOpenChange={(next) => props.onOpenChange?.(next)}
      >
        {props.children}
      </Tooltip>
    </TooltipProvider>
  )
}
