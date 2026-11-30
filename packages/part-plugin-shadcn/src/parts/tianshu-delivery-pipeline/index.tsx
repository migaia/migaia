/**
 * Fine-grained Tianshu part (`shadcn:tianshu-delivery-pipeline`): Connected-points delivery
 * pipeline column (version, build, dev, prod).
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuDeliveryPipeline } from '../../tianshu/panels.tsx'

/** Props accepted by `TianshuDeliveryPipelinePart`. */
type ITianshuDeliveryPipelinePartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuDeliveryPipelinePart',
  props: { title: 'string', steps: 'array' },
  events: [],
  editor: {
    examples: [{ title: 'Release Pipeline', steps: [{ env: 'staging', status: 'ready' }] }],
    category: 'layout',
    label: 'TianshuDeliveryPipeline',
    description: 'Connected-points delivery pipeline column (version, build, dev, prod).'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuDeliveryPipeline` to `pages/*.json`. */
export function TianshuDeliveryPipelinePart(props: ITianshuDeliveryPipelinePartProps) {
  const Component = TianshuDeliveryPipeline as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return <>{Component({ title: '', steps: [], ...(props as Record<string, unknown>) })}</>
}
