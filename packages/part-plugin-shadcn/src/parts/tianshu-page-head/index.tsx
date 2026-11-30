/**
 * Fine-grained Tianshu part (`shadcn:tianshu-page-head`): Page header with 24px title, subtitle,
 * and right-aligned action slots.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuPageHead } from '../../tianshu/app-shell.tsx'

/** Props accepted by `TianshuPageHeadPart`. */
type ITianshuPageHeadPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuPageHeadPart',
  container: true,
  props: { title: 'string', subtitle: 'string' },
  events: [],
  editor: {
    examples: [{ title: 'Orders', description: 'Manage customer orders.' }],
    category: 'layout',
    label: 'TianshuPageHead',
    description: 'Page header with 24px title, subtitle, and right-aligned action slots.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuPageHead` to `pages/*.json`. */
export function TianshuPageHeadPart(props: ITianshuPageHeadPartProps) {
  const Component = TianshuPageHead as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ title: '', ...(props as Record<string, unknown>) })}</>
}
