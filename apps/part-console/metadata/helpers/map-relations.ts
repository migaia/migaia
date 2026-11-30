/** Pure relation-grouping helper for the Obsidian-style Project Map node inspector. */
import { defineHelper } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type { ITianshuContractRow, ITianshuGraphRelationItem } from '@migaia/part-plugin-shadcn'

/** Projects contract KV rows and grouped incoming/outgoing/usedBy relations for `selectedId`. */
export function buildMapRelations(
  graph: IGraph3dData,
  nodeById: ReadonlyMap<string, IGraph3dNode>,
  selectedId: string,
  rawContract: Record<string, unknown> | undefined
) {
  const contractRows: ITianshuContractRow[] = []
  if (rawContract != null) {
    for (const [k, v] of Object.entries(rawContract)) {
      if (v === undefined || v === null) continue
      const val = Array.isArray(v)
        ? v.join(', ')
        : typeof v === 'object'
          ? JSON.stringify(v)
          : String(v)
      if (val !== '') contractRows.push({ id: k, label: k, value: val })
    }
  }
  const incoming: ITianshuGraphRelationItem[] = []
  const outgoing: ITianshuGraphRelationItem[] = []
  for (const e of graph.edges) {
    if (e.to === selectedId) {
      const s = nodeById.get(e.from)
      incoming.push({ id: e.from, label: s?.label ?? e.from, edgeKind: e.kind, nodeKind: s?.kind })
    }
    if (e.from === selectedId) {
      const d = nodeById.get(e.to)
      outgoing.push({ id: e.to, label: d?.label ?? e.to, edgeKind: e.kind, nodeKind: d?.kind })
    }
  }
  const usedBy = incoming.filter(
    (r) => r.edgeKind === 'uses' || r.edgeKind === 'renders' || r.edgeKind === 'reads'
  )
  return { contractRows, incoming, outgoing, usedBy }
}

export default defineHelper({})
