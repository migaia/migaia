/** Pure graph node index and localized toolbar kind-chip builder for `derives/graph-view.ts`. */
import {
  defineHelper,
  resolvePartDisplayInfo,
  type ILocalizedText,
  type IResolvedPartDisplayInfo,
  type IUiLocale
} from '@migaia/part-host'
import type { IGraphTargetOption, IState } from '../types.ts'
import { localizeGraphKind, type IKindChip, type IMapNode } from './graph-projection.ts'
import type { IGraphNodeEntry } from './graph-relations.ts'
import { buildMessageCatalogs } from './message-catalogs.ts'

/** Indexed graph node lookup tables and toolbar kind chips computed in one O(V) pass. */
export type IGraphNodeIndex = {
  readonly nodeByKey: Map<string, IGraphNodeEntry>
  readonly displayByKey: Map<string, IResolvedPartDisplayInfo>
  readonly mapNodes: IMapNode[]
  readonly targets: IGraphTargetOption[]
  readonly toolbarKinds: IKindChip[]
}

/** Indexes graph nodes, resolves localized labels, and builds kind filter chips in O(V). */
export function buildGraphNodeIndex(
  state: IState,
  graphKinds: readonly string[],
  locale: IUiLocale
): IGraphNodeIndex {
  const unitByKey = new Map(state.units.map((u) => [`${u.kind}:${u.id}`, u]))
  const pageTitleById = new Map<string, ILocalizedText>()
  for (const p of state.pages) {
    const t = (p as { readonly title?: ILocalizedText }).title
    if (t !== undefined) pageTitleById.set(p.id, t)
  }
  const msgCatalogs = buildMessageCatalogs(state)
  const displayByKey = new Map<string, IResolvedPartDisplayInfo>()
  const targets: IGraphTargetOption[] = []
  const nodeByKey = new Map<string, IGraphNodeEntry>()
  const kindCounts = new Map<string, number>()
  const mapNodes: IMapNode[] = []

  for (const n of state.graph.nodes) {
    nodeByKey.set(n.key, n)
    kindCounts.set(n.kind, (kindCounts.get(n.kind) ?? 0) + 1)
    const unit = unitByKey.get(n.key)
    const resolved = resolvePartDisplayInfo(
      {
        id: n.id,
        title: n.title ?? (n.kind === 'page' ? pageTitleById.get(n.id) : undefined),
        description: n.description,
        config: unit?.config
      },
      locale,
      msgCatalogs
    )
    displayByKey.set(n.key, resolved)
    mapNodes.push({ id: n.key, kind: n.kind, label: resolved.label })
    if (n.kind !== 'node') targets.push({ value: `${n.kind}:${n.id}`, label: resolved.label })
  }

  const activeKindSet = new Set(graphKinds)
  const toolbarKinds: IKindChip[] = []
  for (const [kind, count] of kindCounts) {
    /** Localized kind name. */
    const label = localizeGraphKind(kind, locale)
    toolbarKinds.push({
      id: kind,
      label,
      count,
      active: activeKindSet.has(kind),
      buttonLabel: `${label} ${count}`
    })
  }
  return { nodeByKey, displayByKey, mapNodes, targets, toolbarKinds }
}

export default defineHelper({})
