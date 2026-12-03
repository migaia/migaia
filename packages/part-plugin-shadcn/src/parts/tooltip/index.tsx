/**
 * Shared shadcn Tooltip part (`shadcn:tooltip`) backed by Radix Tooltip with self-contained
 * provider.
 */
import type { ReactNode } from 'react'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '../../ui/tooltip.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTooltip`. */
type IShadcnTooltipProps = {
  readonly content?: string
  readonly triggerLabel?: string
  /** Node of the `trigger` slot, rendered as the trigger instead of the `triggerLabel` button. */
  readonly trigger?: ReactNode
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  readonly delayDuration?: number
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tooltip', kind: 'third-party' },
  library: 'shadcn',
  slots: ['trigger'],
  component: 'ShadcnTooltip',
  container: true,
  props: {
    content: 'string',
    triggerLabel: 'string',
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    delayDuration: 'number',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'overlay',
    title: { zh: '文字提示', en: 'Tooltip' },
    label: 'Tooltip',
    description: {
      zh: '鼠标悬停时显示的简短文字提示',
      en: 'Accessible hover/focus tooltip wrapping child content or trigger text.'
    },
    examples: [
      {
        triggerLabel: { zh: '悬停查看', en: 'Hover me' },
        content: { zh: '实用操作提示', en: 'Helpful hint' },
        side: 'top'
      },
      { delayDuration: 1, testId: 'shadcn-tooltip' }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Radix Tooltip wrapping children or trigger label with a floating hint. */
export function ShadcnTooltip(props: IShadcnTooltipProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <TooltipProvider delayDuration={props.delayDuration ?? 300}>
      <Tooltip>
        <TooltipTrigger asChild>
          <span
            className={`inline-flex items-center ${props.className ?? ''}`}
            style={props.style}
            {...(props.attrs as object)}
            {...testAttr}
          >
            {props.trigger ?? props.children ?? props.triggerLabel}
          </span>
        </TooltipTrigger>
        {props.content ? (
          <TooltipContent side={props.side ?? 'top'}>{props.content}</TooltipContent>
        ) : null}
      </Tooltip>
    </TooltipProvider>
  )
}
