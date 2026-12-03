/**
 * Fine-grained Tianshu part (`shadcn:tianshu-graph-inspector`): Obsidian-like 3D map right
 * inspector panel.
 */
import type { ReactNode } from 'react'
import { definePart, type IRootProps } from '@migaia/part-host'
import type { IShadcnPartInput } from '../../helpers.ts'
import { TianshuGraphInspector } from '../../tianshu/graph-inspector.tsx'

type ITianshuGraphInspectorPartProps = Readonly<Record<string, unknown>> & {
  readonly children?: ReactNode
} & IRootProps

export default definePart({
  library: 'shadcn',
  component: 'TianshuGraphInspectorPart',
  props: {
    kindLabel: 'string',
    title: 'string',
    titleMono: 'boolean',
    address: 'string',
    copyLabel: 'string',
    location: 'string',
    description: 'string',
    contractLabel: 'string',
    contractRows: 'array',
    incomingLabel: 'string',
    incoming: 'array',
    outgoingLabel: 'string',
    outgoing: 'array',
    usedByLabel: 'string',
    usedBy: 'array',
    depthLabel: 'string',
    depth: 'string',
    depthOptions: 'array',
    openEditorLabel: 'string',
    pointAgentLabel: 'string',
    closeLabel: 'string'
  },
  events: [
    'copyAddress',
    'openLocation',
    'depthChange',
    'selectNode',
    'openEditor',
    'pointAgent',
    'close'
  ],
  editor: {
    examples: [{ title: 'orders-table', kind: 'node' }],
    category: 'data',
    label: 'TianshuGraphInspector',
    description: 'Obsidian-like 3D metadata graph right-side inspector panel.'
  }
} satisfies IShadcnPartInput as unknown as Parameters<typeof definePart>[0])

/** Metadata-composable wrapper exposing `TianshuGraphInspector` to `pages/*.json`. */
export function TianshuGraphInspectorPart(props: ITianshuGraphInspectorPartProps) {
  const Component = TianshuGraphInspector as unknown as (
    input: Record<string, unknown>
  ) => ReactNode
  return (
    <>
      {Component({ kindLabel: '', title: '', address: '', ...(props as Record<string, unknown>) })}
    </>
  )
}
