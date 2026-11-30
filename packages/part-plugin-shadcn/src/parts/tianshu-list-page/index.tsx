/**
 * Fine-grained Tianshu part (`shadcn:tianshu-list-page`): List page container with search input,
 * segmented filters, count label, and body slot.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuListPage } from '../../tianshu/list-page.tsx'

/** Props accepted by `TianshuListPagePart`. */
type ITianshuListPagePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuListPagePart',
  container: true,
  props: {
    searchValue: 'string',
    searchPlaceholder: 'string',
    searchAriaLabel: 'string',
    filters: 'array',
    activeFilter: 'string',
    filtersAriaLabel: 'string',
    countLabel: 'string'
  },
  events: ['searchChange', 'filterChange'],
  editor: {
    examples: [{ searchPlaceholder: 'Search items…', countLabel: '12 items' }],
    category: 'layout',
    label: 'TianshuListPage',
    description:
      'List page container with search input, segmented filters, count label, and body slot.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuListPage` to `pages/*.json`. */
export function TianshuListPagePart(props: ITianshuListPagePartProps) {
  const Component = TianshuListPage as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ filters: [], ...(props as Record<string, unknown>) })}</>
}
