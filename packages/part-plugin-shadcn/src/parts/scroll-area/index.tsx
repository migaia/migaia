/** Shared shadcn ScrollArea container part (`shadcn:scroll-area`) backed by Radix ScrollArea. */
import type { ReactNode } from 'react'
import { ScrollArea } from '../../ui/scroll-area.tsx'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnScrollArea`. */
type IShadcnScrollAreaProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'wraps Radix ScrollArea', kind: 'third-party' },
  library: 'shadcn',
  component: 'ShadcnScrollArea',
  container: true,
  props: {
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'layout',
    title: { zh: '滚动区域', en: 'Scroll Area' },
    label: 'Scroll Area',
    description: {
      zh: '带自定义滚动条的内容滚动区域',
      en: 'Styled scrollable viewport container.'
    },
    examples: [{ className: 'h-48' }, { testId: 'shadcn-scroll-area' }],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn scrollable container wrapping child content in a styled viewport. */
export function ShadcnScrollArea(props: IShadcnScrollAreaProps) {
  /** Optional explicit `data-testid` override when `testId` prop is supplied. */
  const testAttr = props.testId !== undefined ? { 'data-testid': props.testId } : undefined
  return (
    <ScrollArea
      {...(props.attrs as object)}
      {...testAttr}
      style={props.style}
      className={props.className}
    >
      {props.children}
    </ScrollArea>
  )
}
