/** Shadcn tooltip content part (`shadcn:tooltip-content`): the text a tooltip shows. */
import { TooltipContent } from '../../ui/tooltip.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnTooltipContent`. */
type IShadcnTooltipContentProps = {
  readonly text?: string
  readonly side?: 'top' | 'right' | 'bottom' | 'left'
  readonly testId?: string
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix Tooltip content', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnTooltipContent',
  marker: 'attrs',
  props: {
    text: 'string',
    side: { type: 'string', options: ['top', 'right', 'bottom', 'left'] },
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    preview: { parents: [{ part: 'shadcn:tooltip', props: { defaultOpen: true } }] },
    category: 'overlay',
    title: { zh: '提示内容', en: 'Tooltip content' },
    label: 'Tooltip content',
    description: { zh: '提示内容文字', en: 'Tooltip content text.' },
    examples: [
      {
        text: { zh: '复制链接', en: 'Copy link' },
        side: 'top',
        className: 'max-w-xs',
        testId: 'shadcn-tooltip-content'
      }
    ]
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** The text a tooltip shows. */
export function ShadcnTooltipContent(props: IShadcnTooltipContentProps) {
  return (
    <TooltipContent
      className={props.className}
      side={props.side ?? 'top'}
      style={props.style}
      {...(props.attrs as object)}
      {...testIdAttr(props.testId)}
    >
      {props.text}
    </TooltipContent>
  )
}
