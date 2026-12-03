/** Shared shadcn Empty part (`shadcn:empty`) presenting structured empty-state messages and actions. */
import type { ReactNode } from 'react'
import { Inbox } from 'lucide-react'
import { definePart, type IRootProps } from '@migaia/part-host'
import { testIdAttr, type IShadcnPartInput } from '../../helpers.ts'

/** Props accepted by `ShadcnEmpty`. */
type IShadcnEmptyProps = {
  readonly title?: string
  readonly description?: string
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
    title: 'string',
    description: 'string',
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
        title: { zh: '暂无结果', en: 'No results' },
        description: { zh: '请尝试调整筛选条件。', en: 'Try adjusting your filters.' }
      }
    ],
    dropConstraints: { accepts: ['*'] }
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/**
 * Shared shadcn Empty placeholder block with icon, heading, description, and optional action
 * children.
 */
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
      {props.title ? <div className="text-sm font-medium">{props.title}</div> : null}
      {props.description ? (
        <p className="max-w-xs text-xs text-muted-foreground">{props.description}</p>
      ) : null}
      {props.children}
    </div>
  )
}
