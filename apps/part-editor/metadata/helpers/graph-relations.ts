/** Inspector relation items and the text summary of the inspected node for `derives/graph-view.ts`. */
import { defineHelper, type IResolvedPartDisplayInfo } from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { IEdge } from '../types.ts'
import type { IInspectorRelation } from './graph-projection.ts'

/** Minimal graph node entry needed to format inspector relations and text summaries. */
export type IGraphNodeEntry = {
  readonly key: string
  readonly kind: string
  readonly id: string
  readonly path: string
  readonly material?: string
}

/** Projects graph edges onto inspector relation items (`outgoing`, `incoming`, `usedBy`). */
export function mapInspectorRelations(
  edges: readonly IEdge[],
  pickEndpoint: 'from' | 'to',
  displayByKey: ReadonlyMap<string, IResolvedPartDisplayInfo>,
  nodeByKey: ReadonlyMap<string, IGraphNodeEntry>
): IInspectorRelation[] {
  return edges.map((e, index) => {
    const endpoint = pickEndpoint === 'to' ? e.to : e.from
    const d = displayByKey.get(endpoint)
    return {
      key: `${e.type}:${endpoint}:${index}`,
      id: endpoint,
      label: d?.label ?? nodeByKey.get(endpoint)?.id ?? endpoint,
      mono: d ? !d.hasTitle : true,
      edgeKind: e.type
    }
  })
}

/** Formats the readable multi-line outgoing/incoming text summary for the inspected graph node. */
export function formatGraphSummary(
  inspectedNode: IGraphNodeEntry | undefined,
  inspectedLabel: string,
  fallbackKey: string,
  outEdges: readonly IEdge[],
  inEdges: readonly IEdge[],
  catalog: (typeof studioMessages)['en'] | (typeof studioMessages)['zh']
): string {
  if (!inspectedNode) return `${catalog.graphNotFound}: ${fallbackKey}`
  const lines = [
    `${inspectedNode.kind} "${inspectedLabel}"  (${inspectedNode.path}${inspectedNode.material ? ` · ${inspectedNode.material}` : ''})`,
    '',
    `${catalog.graphOutgoing} (${outEdges.length}):`,
    ...(outEdges.length > 0
      ? outEdges.map((e) => `  --[${e.type}${e.label ? `:${e.label}` : ''}]--> ${e.to}`)
      : [`  ${catalog.noneLabel}`]),
    '',
    `${catalog.graphIncoming} (${inEdges.length}):`,
    ...(inEdges.length > 0
      ? inEdges.map((e) => `  <--[${e.type}${e.label ? `:${e.label}` : ''}]-- ${e.from}`)
      : [`  ${catalog.noneLabel}`])
  ]
  return lines.join('\n')
}

export default defineHelper({})
