/**
 * Shared shadcn Empty part (`shadcn:empty`): a centered empty-state block with an icon. Metadata
 * composes its heading, description and actions inside it.
 */
import type { ReactNode } from 'react'
import { Inbox } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnEmpty`. */
type IShadcnEmptyProps = {
  readonly testId?: string
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  escape: { reason: 'one styled element of the shadcn design system', kind: 'primitive' },
  library: 'shadcn',
  component: 'ShadcnEmpty',
  marker: 'attrs',
  container: true,
  props: {
    className: 'string',
    testId: 'string'
  },
  events: [],
  editor: {
    category: 'display',
    title: { zh: '空状态', en: 'Empty State' },
    label: 'Empty State',
    description: {
      zh: '无数据或空列表时的引导占位视图',
      en: 'Centered placeholder block for empty lists, tables, or search results.'
    },
    examples: [
      {
        testId: 'shadcn-empty',
        className: 'min-h-40'
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Shared shadcn Empty placeholder block: its icon followed by the parts metadata composes. */
export function ShadcnEmpty(props: IShadcnEmptyProps) {
  /** Optional explicit `data-testid` attribute. */
  const testAttr = testIdAttr(props.testId)
  return (
    <div
      data-slot="empty"
      className={`flex flex-col items-center justify-center gap-2 rounded-lg border border-dashed p-6 text-center ${props.className ?? ''}`}
      style={props.style}
      {...(props.attrs as object)}
      {...testAttr}
    >
      <Inbox className="size-8 text-muted-foreground/60" aria-hidden="true" />
      {props.children}
    </div>
  )
}
