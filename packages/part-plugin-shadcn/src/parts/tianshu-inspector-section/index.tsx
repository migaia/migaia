/**
 * Fine-grained Tianshu part (`shadcn:tianshu-inspector-section`): Inspector section with 12px muted
 * heading and key-value property grid.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuInspectorSection } from '../../tianshu/inspector-controls.tsx'

/** Props accepted by `TianshuInspectorSectionPart`. */
type ITianshuInspectorSectionPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuInspectorSectionPart',
  container: true,
  props: { title: 'string', rows: 'array', emptyLabel: 'string' },
  events: [],
  editor: {
    examples: [{ title: 'Content' }],
    category: 'layout',
    label: 'TianshuInspectorSection',
    description: 'Inspector section with 12px muted heading and key-value property grid.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuInspectorSection` to `pages/*.json`. */
export function TianshuInspectorSectionPart(props: ITianshuInspectorSectionPartProps) {
  const Component = TianshuInspectorSection as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return <>{Component({ title: '', rows: [], ...(props as Record<string, unknown>) })}</>
}
