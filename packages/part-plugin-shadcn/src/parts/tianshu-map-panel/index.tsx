/**
 * Fine-grained Tianshu part (`shadcn:tianshu-map-panel`): 520px radial map container with floating
 * tools, legend, and optional agent card.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuMapPanel } from '../../tianshu/panels.tsx'

/** Props accepted by `TianshuMapPanelPart`. */
type ITianshuMapPanelPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuMapPanelPart',
  container: true,
  props: { ariaLabel: 'string', legend: 'array' },
  events: [],
  editor: {
    examples: [{ ariaLabel: 'Project map', legend: [{ label: 'Page', color: '#60a5fa' }] }],
    category: 'layout',
    label: 'TianshuMapPanel',
    description: '520px radial map container with floating tools, legend, and optional agent card.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuMapPanel` to `pages/*.json`. */
export function TianshuMapPanelPart(props: ITianshuMapPanelPartProps) {
  const Component = TianshuMapPanel as unknown as (input: Record<string, unknown>) => ReactNode
  return <>{Component({ legend: [], ...(props as Record<string, unknown>) })}</>
}
