/**
 * Fine-grained Tianshu part (`shadcn:tianshu-empty-state`): Centered empty state panel with title,
 * description, and primary action slot.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuEmptyState } from '../../tianshu/data-table.tsx'

/** Props accepted by `TianshuEmptyStatePart`. */
type ITianshuEmptyStatePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuEmptyStatePart',
  container: true,
  props: { title: 'string', description: 'string' },
  events: [],
  editor: {
    examples: [{ title: 'Nothing here yet', description: 'Create your first item.' }],
    category: 'layout',
    label: 'TianshuEmptyState',
    description: 'Centered empty state panel with title, description, and primary action slot.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuEmptyState` to `pages/*.json`. */
export function TianshuEmptyStatePart(props: ITianshuEmptyStatePartProps) {
  const Component = TianshuEmptyState as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ title: '', ...(props as Record<string, unknown>) })}</>
}
