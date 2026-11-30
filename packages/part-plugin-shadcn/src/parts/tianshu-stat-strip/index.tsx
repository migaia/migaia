/**
 * Fine-grained Tianshu part (`shadcn:tianshu-stat-strip`): Four-column hairline-divided stat strip
 * with tabular numerals.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuStatStrip } from '../../tianshu/cards.tsx'

/** Props accepted by `TianshuStatStripPart`. */
type ITianshuStatStripPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuStatStripPart',
  props: { items: 'array' },
  events: [],
  editor: {
    examples: [{ items: [{ label: 'Projects', value: '5' }] }],
    category: 'layout',
    label: 'TianshuStatStrip',
    description: 'Four-column hairline-divided stat strip with tabular numerals.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuStatStrip` to `pages/*.json`. */
export function TianshuStatStripPart(props: ITianshuStatStripPartProps) {
  const Component = TianshuStatStrip as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ items: [], ...(props as Record<string, unknown>) })}</>
}
