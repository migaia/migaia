/**
 * Fine-grained Tianshu part (`shadcn:tianshu-table-skeleton`): 52px-row table loading skeleton
 * matching TianshuDataTable geometry.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuTableSkeleton } from '../../tianshu/data-table.tsx'

/** Props accepted by `TianshuTableSkeletonPart`. */
type ITianshuTableSkeletonPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuTableSkeletonPart',
  props: { columns: 'number', rows: 'number', ariaLabel: 'string' },
  events: [],
  editor: {
    examples: [{ rows: 4 }],
    category: 'layout',
    label: 'TianshuTableSkeleton',
    description: '52px-row table loading skeleton matching TianshuDataTable geometry.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuTableSkeleton` to `pages/*.json`. */
export function TianshuTableSkeletonPart(props: ITianshuTableSkeletonPartProps) {
  const Component = TianshuTableSkeleton as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ columns: 3, rows: [], ...(props as Record<string, unknown>) })}</>
}
