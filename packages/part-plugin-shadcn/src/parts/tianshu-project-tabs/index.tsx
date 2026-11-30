/**
 * Fine-grained Tianshu part (`shadcn:tianshu-project-tabs`): Horizontal project navigation tab bar
 * with 2px accent underline.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuProjectTabs } from '../../tianshu/project-tabs.tsx'

/** Props accepted by `TianshuProjectTabsPart`. */
type ITianshuProjectTabsPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuProjectTabsPart',
  props: { items: 'array', activeId: 'string', ariaLabel: 'string' },
  events: ['select'],
  editor: {
    examples: [{ activeId: 'map', items: [{ id: 'map', label: 'Map' }] }],
    category: 'layout',
    label: 'TianshuProjectTabs',
    description: 'Horizontal project navigation tab bar with 2px accent underline.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuProjectTabs` to `pages/*.json`. */
export function TianshuProjectTabsPart(props: ITianshuProjectTabsPartProps) {
  const Component = TianshuProjectTabs as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ items: [], ...(props as Record<string, unknown>) })}</>
}
