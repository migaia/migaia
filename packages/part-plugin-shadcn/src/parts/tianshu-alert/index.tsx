/**
 * Fine-grained Tianshu part (`shadcn:tianshu-alert`): In-form alert banner with bold lead and plain
 * explanation.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuAlert } from '../../tianshu/form-primitives.tsx'

/** Props accepted by `TianshuAlertPart`. */
type ITianshuAlertPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuAlertPart',
  props: { lead: 'string', message: 'string', tone: 'string', role: 'string' },
  events: [],
  editor: {
    examples: [{ lead: 'Notice', message: 'Workspace is up to date.', tone: 'info' }],
    category: 'layout',
    label: 'TianshuAlert',
    description: 'In-form alert banner with bold lead and plain explanation.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuAlert` to `pages/*.json`. */
export function TianshuAlertPart(props: ITianshuAlertPartProps) {
  const Component = TianshuAlert as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ lead: '', message: '', ...(props as Record<string, unknown>) })}</>
}
