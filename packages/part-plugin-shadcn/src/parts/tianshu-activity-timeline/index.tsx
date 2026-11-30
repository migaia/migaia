/**
 * Fine-grained Tianshu part (`shadcn:tianshu-activity-timeline`): Connected-points vertical
 * activity timeline panel.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuActivityTimeline } from '../../tianshu/panels.tsx'

/** Props accepted by `TianshuActivityTimelinePart`. */
type ITianshuActivityTimelinePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuActivityTimelinePart',
  props: { title: 'string', items: 'array', emptyText: 'string' },
  events: [],
  editor: {
    examples: [{ title: 'Recent activity', items: [] }],
    category: 'layout',
    label: 'TianshuActivityTimeline',
    description: 'Connected-points vertical activity timeline panel.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuActivityTimeline` to `pages/*.json`. */
export function TianshuActivityTimelinePart(props: ITianshuActivityTimelinePartProps) {
  const Component = TianshuActivityTimeline as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return <>{Component({ title: '', items: [], ...(props as Record<string, unknown>) })}</>
}
