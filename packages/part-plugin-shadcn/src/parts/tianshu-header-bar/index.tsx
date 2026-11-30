/**
 * Fine-grained Tianshu part (`shadcn:tianshu-header-bar`): Sticky 56px header bar with
 * connected-point crumbs, search trigger, and utility slot.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuHeaderBar } from '../../tianshu/app-shell.tsx'

/** Props accepted by `TianshuHeaderBarPart`. */
type ITianshuHeaderBarPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuHeaderBarPart',
  container: true,
  props: {
    crumbs: 'array',
    crumbsAriaLabel: 'string',
    searchPlaceholder: 'string',
    searchShortcut: 'string'
  },
  events: ['searchClick'],
  editor: {
    examples: [{ crumbs: [{ label: 'Acme' }, { label: 'Orders' }], searchPlaceholder: 'Jump to…' }],
    category: 'layout',
    label: 'TianshuHeaderBar',
    description:
      'Sticky 56px header bar with connected-point crumbs, search trigger, and utility slot.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuHeaderBar` to `pages/*.json`. */
export function TianshuHeaderBarPart(props: ITianshuHeaderBarPartProps) {
  const Component = TianshuHeaderBar as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ crumbs: [], ...(props as Record<string, unknown>) })}</>
}
