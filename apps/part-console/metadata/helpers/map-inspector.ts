/** Pure Obsidian-style selected-node inspector projector for `project-map-view`. */
import {
  defineHelper,
  normalizeUiLocale,
  resolvePartDisplayInfo,
  type ILocalizedText
} from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import { govKindLabel } from './gov-labels.ts'
import type { IProjectMapNodeMeta } from './map-graph.ts'
import {
  buildMapDepthOptions,
  buildProjectSummaryInspector,
  resolveNodeLocation
} from './map-inspector-summary.ts'
import { buildMapRelations } from './map-relations.ts'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Projects the Obsidian-style inspector model for any selected graph node or project summary. */
export function buildMapInspector(
  graph: IGraph3dData,
  selectedId: string,
  detailRaw: unknown,
  localDepth: number,
  locale: string,
  projectTitle = '',
  metaById?: ReadonlyMap<string, IProjectMapNodeMeta>
) {
  if (selectedId === '') {
    return buildProjectSummaryInspector(graph, localDepth, locale, projectTitle, metaById)
  }
  const nodeById = new Map<string, IGraph3dNode>(graph.nodes.map((node) => [node.id, node]))
  const node = nodeById.get(selectedId)
  const meta = metaById?.get(selectedId)
  const detail = detailRaw as Record<string, unknown> | null | undefined
  const dn = (detail?.node ?? detail) as Record<string, unknown> | null | undefined
  const matches =
    dn != null && (String(dn.id ?? '') === selectedId || String(dn.address ?? '') === selectedId)
  const rels = buildMapRelations(
    graph,
    nodeById,
    selectedId,
    matches ? (detail?.contract as Record<string, unknown> | undefined) : undefined,
    locale,
    metaById
  )
  const rawKind = (matches && typeof dn.kind === 'string' ? dn.kind : node?.kind) ?? 'part'
  const rawUnitId =
    (matches && typeof dn.label === 'string' && dn.label.trim() !== ''
      ? dn.label.trim()
      : meta?.rawId) ?? selectedId
  const rawTitle =
    (matches ? (dn.title as ILocalizedText | undefined) : undefined) ?? meta?.rawTitle
  const rawDesc =
    (matches ? (dn.description as ILocalizedText | undefined) : undefined) ?? meta?.rawDesc
  const resolved = resolvePartDisplayInfo(
    { id: rawUnitId, title: rawTitle, description: rawDesc },
    normalizeUiLocale(locale, CONSOLE_DEFAULT_LOCALE)
  )
  const fallbackRows = [
    { id: 'kind', label: tConsole(locale, 'common.kind'), value: govKindLabel(locale, rawKind) },
    {
      id: 'links',
      label: tConsole(locale, 'map.incomingLabel'),
      value: `${rels.incoming.length} / ${rels.outgoing.length}`
    }
  ]
  return {
    kindLabel: govKindLabel(locale, rawKind),
    title: resolved.label,
    titleMono: !resolved.hasTitle,
    address: (matches && typeof dn.address === 'string' ? dn.address : node?.address) ?? selectedId,
    location: resolveNodeLocation(dn, matches),
    description: resolved.description || undefined,
    ...rels,
    contractRows: rels.contractRows.length > 0 ? rels.contractRows : fallbackRows,
    depth: String(localDepth),
    depthOptions: buildMapDepthOptions(locale)
  }
}

export default defineHelper({})
