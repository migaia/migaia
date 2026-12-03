/** Pure message-catalog and relation-summary helpers for `derives/graph-view.ts`. */
import {
  defineHelper,
  type IPartMessageCatalogs,
  type IResolvedPartDisplayInfo
} from '@migaia/part-host'
import type { studioMessages } from '../messages/studio.ts'
import type { IEdge, IState } from '../types.ts'
import type { IInspectorRelation } from './graph-projection.ts'

/** Minimal graph node entry needed to format inspector relations and text summaries. */
export type IGraphNodeEntry = {
  readonly key: string
  readonly kind: string
  readonly id: string
  readonly path: string
  readonly material?: string
}

/** Collects flattened locale message catalogs from project `messages` units for `{ $t }` titles. */
export function buildMessageCatalogs(state: IState): IPartMessageCatalogs {
  const zh: Record<string, string> = {}
  const en: Record<string, string> = {}
  for (const unit of state.units) {
    if (unit.kind !== 'messages' || !unit.config) continue
    const localesMap = (unit.config.locales ?? unit.config.messages ?? unit.config) as Readonly<
      Record<string, Readonly<Record<string, unknown>> | undefined>
    >
    for (const [k, v] of Object.entries(localesMap.zh ?? {})) {
      if (typeof v === 'string' && v.trim() !== '') {
        zh[k] = v.trim()
        zh[`${unit.id}:${k}`] = v.trim()
      }
    }
    for (const [k, v] of Object.entries(localesMap.en ?? {})) {
      if (typeof v === 'string' && v.trim() !== '') {
        en[k] = v.trim()
        en[`${unit.id}:${k}`] = v.trim()
      }
    }
  }
  return { zh, en }
}

/** Projects graph edges onto inspector relation items (`outgoing`, `incoming`, `usedBy`). */
export function mapInspectorRelations(
  edges: readonly IEdge[],
  pickEndpoint: 'from' | 'to',
  displayByKey: ReadonlyMap<string, IResolvedPartDisplayInfo>,
  nodeByKey: ReadonlyMap<string, IGraphNodeEntry>
): IInspectorRelation[] {
  return edges.map((e) => {
    const endpoint = pickEndpoint === 'to' ? e.to : e.from
    const d = displayByKey.get(endpoint)
    return {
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
