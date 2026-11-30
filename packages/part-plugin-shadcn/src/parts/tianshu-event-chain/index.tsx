/**
 * Fine-grained Tianshu part (`shadcn:tianshu-event-chain`): Connected-steps event chain list for
 * editor inspectors.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuEventChain } from '../../tianshu/event-chain.tsx'

/** Props accepted by `TianshuEventChainPart`. */
type ITianshuEventChainPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuEventChainPart',
  container: true,
  props: { steps: 'array', emptyLabel: 'string', addLabel: 'string' },
  events: ['add'],
  editor: {
    examples: [{ event: 'click', steps: [] }],
    category: 'layout',
    label: 'TianshuEventChain',
    description: 'Connected-steps event chain list for editor inspectors.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuEventChain` to `pages/*.json`. */
export function TianshuEventChainPart(props: ITianshuEventChainPartProps) {
  const Component = TianshuEventChain as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ steps: [], ...(props as Record<string, unknown>) })}</>
}
