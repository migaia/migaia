/** Pure relation-grouping projector for the Obsidian-style Project Map node inspector. */
import { defineHelper } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type { ITianshuGraphRelationItem } from '@migaia/part-plugin-shadcn'
import { buildContractRows } from './map-contract.ts'
import type { IProjectMapNodeMeta } from './map-graph.ts'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Maps graph edge kinds to localized console message keys. */
const EDGE_KIND_KEYS: Readonly<Record<string, IConsoleMessageKey>> = {
  reads: 'map.edgeReads',
  writes: 'map.edgeWrites',
  'instance-of': 'map.edgeUses',
  uses: 'map.edgeUses',
  renders: 'map.edgeRenders',
  calls: 'map.edgeCalls',
  navigates: 'map.edgeNavigates',
  binds: 'map.edgeBinds'
}

/**
 * One related node listed in the inspector. `key` joins edge kind, node id and edge position, so it
 * stays unique as a template key when two edges join the same pair of nodes.
 */
export type IMapRelation = ITianshuGraphRelationItem & { readonly key: string }

/** Edge kinds counted in the inspector's "Used by" section. */
const USED_BY_EDGE_KINDS: ReadonlySet<string> = new Set(['uses', 'renders', 'reads', 'instance-of'])

/** Localizes a graph edge kind via `messages/console.ts`. */
function localizeEdgeKind(edgeKind: string, locale: string): string {
  const key = EDGE_KIND_KEYS[edgeKind]
  return key !== undefined ? tConsole(locale, key) : edgeKind
}

/**
 * Projects clean contract KV rows and localized incoming/outgoing/usedBy relations for
 * `selectedId`.
 */
export function buildMapRelations(
  graph: IGraph3dData,
  nodeById: ReadonlyMap<string, IGraph3dNode>,
  selectedId: string,
  rawContract: Record<string, unknown> | undefined,
  locale: string = CONSOLE_DEFAULT_LOCALE,
  metaById?: ReadonlyMap<string, IProjectMapNodeMeta>
) {
  const contractRows = buildContractRows(rawContract, locale)
  const incoming: IMapRelation[] = []
  const outgoing: IMapRelation[] = []
  const usedBy: IMapRelation[] = []
  for (let index = 0; index < graph.edges.length; index++) {
    /** Edge at this position. */
    const edge = graph.edges[index]!
    if (edge.to === selectedId) {
      const sourceNode = nodeById.get(edge.from)
      const meta = metaById?.get(edge.from)
      const item: IMapRelation = {
        key: `${edge.kind}:${edge.from}:${index}`,
        id: edge.from,
        label: meta?.label ?? sourceNode?.label ?? edge.from,
        mono: meta ? !meta.hasTitle : true,
        edgeKind: localizeEdgeKind(edge.kind, locale),
        nodeKind: sourceNode?.kind
      }
      incoming.push(item)
      if (USED_BY_EDGE_KINDS.has(edge.kind)) usedBy.push(item)
    }
    if (edge.from === selectedId) {
      const targetNode = nodeById.get(edge.to)
      const meta = metaById?.get(edge.to)
      outgoing.push({
        key: `${edge.kind}:${edge.to}:${index}`,
        id: edge.to,
        label: meta?.label ?? targetNode?.label ?? edge.to,
        mono: meta ? !meta.hasTitle : true,
        edgeKind: localizeEdgeKind(edge.kind, locale),
        nodeKind: targetNode?.kind
      })
    }
  }
  return { contractRows, incoming, outgoing, usedBy }
}

export default defineHelper({})
