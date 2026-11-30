/**
 * Fine-grained Tianshu part (`shadcn:tianshu-auth-split`): Split sign-in layout with ambient left
 * art column and centered 380px form column.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuAuthSplit } from '../../tianshu/auth-split.tsx'

/** Props accepted by `TianshuAuthSplitPart`. */
type ITianshuAuthSplitPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuAuthSplitPart',
  container: true,
  props: { brandTitle: 'string', title: 'string', subtitle: 'string' },
  events: [],
  editor: {
    examples: [{ title: 'Sign in to Tianshu' }],
    category: 'layout',
    label: 'TianshuAuthSplit',
    description: 'Split sign-in layout with ambient left art column and centered 380px form column.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuAuthSplit` to `pages/*.json`. */
export function TianshuAuthSplitPart(props: ITianshuAuthSplitPartProps) {
  const Component = TianshuAuthSplit as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ title: '', ...(props as Record<string, unknown>) })}</>
}
