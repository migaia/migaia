/**
 * Fine-grained Tianshu part (`shadcn:tianshu-graph-toolbar`): graph search + kind filter chips +
 * count.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuGraphToolbar } from '../../tianshu/graph-toolbar.tsx'

type ITianshuGraphToolbarPartProps = Readonly<Record<string, unknown>> & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuGraphToolbarPart',
  props: {
    searchValue: 'string',
    searchPlaceholder: 'string',
    searchAriaLabel: 'string',
    kinds: 'array',
    countLabel: 'string'
  },
  events: ['searchChange', 'toggleKind'],
  editor: {
    examples: [{ countLabel: '12 · 18' }],
    category: 'data',
    label: 'TianshuGraphToolbar',
    description: 'Graph search input, metadata kind filter chips, and node/edge count toolbar.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuGraphToolbar` to `pages/*.json`. */
export function TianshuGraphToolbarPart(props: ITianshuGraphToolbarPartProps) {
  const Component = TianshuGraphToolbar as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ ...(props as Record<string, unknown>) })}</>
}
