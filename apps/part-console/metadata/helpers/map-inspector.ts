/** Pure Obsidian-style node inspector projector for `project-map-view` (works for every node kind). */
import { defineHelper, resolvePartDisplayInfo } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { govKindLabel } from './gov-labels.ts'
import { buildMapRelations, sanitizeLocationPath } from './map-relations.ts'
import { tConsole } from '../messages/console.ts'

/** Projects the Obsidian-style inspector model for any selected graph node, or project summary when idle. */
export function buildMapInspector(
  graph: IGraph3dData,
  selectedId: string,
  detailRaw: unknown,
  localDepth: number,
  locale: string,
  projectTitle = ''
) {
  const depthOptions: readonly ITianshuSegmentOption[] = [
    { id: '0', label: tConsole(locale, 'map.depthAll') },
    { id: '1', label: '1' },
    { id: '2', label: '2' },
    { id: '3', label: '3' }
  ]
  if (selectedId === '') {
    const pageNodes = graph.nodes.filter((n) => n.kind === 'page').slice(0, 8)
    const label = projectTitle !== '' ? projectTitle : tConsole(locale, 'map.projectSummary')
    return {
      kindLabel: tConsole(locale, 'nav.scopeProject'),
      title: label,
      address: label,
      location: undefined,
      description: tConsole(locale, 'map.selectNodeHint'),
      contractRows: [
        { id: 'nodes', label: tConsole(locale, 'common.kind'), value: `${graph.nodes.length}` },
        { id: 'edges', label: tConsole(locale, 'map.outgoingLabel'), value: `${graph.edges.length}` }
      ],
      incoming: [],
      outgoing: pageNodes.map((p) => ({ id: p.id, label: p.label, edgeKind: govKindLabel(locale, 'page'), nodeKind: p.kind })),
      usedBy: [],
      depth: String(localDepth),
      depthOptions
    }
  }
  const nodeById = new Map<string, IGraph3dNode>(graph.nodes.map((n) => [n.id, n]))
  const node = nodeById.get(selectedId)
  const detail = detailRaw as Record<string, unknown> | null | undefined
  const dn = (detail?.node ?? detail) as Record<string, unknown> | null | undefined
  const matches = dn != null && (String(dn.id ?? '') === selectedId || String(dn.address ?? '') === selectedId)
  const loc = matches ? (dn.loc as { readonly file?: string; readonly line?: number } | undefined) : undefined
  const file = sanitizeLocationPath(typeof loc?.file === 'string' ? loc.file : matches && typeof dn.file === 'string' ? dn.file : undefined)
  const line = typeof loc?.line === 'number' ? loc.line : matches && typeof dn.line === 'number' ? dn.line : undefined
  const rels = buildMapRelations(graph, nodeById, selectedId, matches ? (detail?.contract as Record<string, unknown> | undefined) : undefined, locale)
  const rawKind = (matches && typeof dn.kind === 'string' ? dn.kind : node?.kind) ?? 'part'
  const rawTitle = (matches && typeof dn.label === 'string' ? dn.label : node?.label) ?? selectedId
  const rawDesc = matches && typeof dn.description === 'string' ? dn.description : undefined
  const resolved = resolvePartDisplayInfo(
    { id: selectedId, title: rawTitle, description: rawDesc },
    locale === 'en' ? 'en' : 'zh'
  )
  return {
    kindLabel: govKindLabel(locale, rawKind),
    title: resolved.label,
    address: (matches && typeof dn.address === 'string' ? dn.address : node?.address) ?? selectedId,
    location: file !== undefined ? (line !== undefined ? `${file}:${line}` : file) : undefined,
    description: resolved.description || rawDesc,
    ...rels,
    contractRows:
      rels.contractRows.length > 0
        ? rels.contractRows
        : [
            { id: 'kind', label: tConsole(locale, 'common.kind'), value: govKindLabel(locale, rawKind) },
            { id: 'links', label: tConsole(locale, 'map.incomingLabel'), value: `${rels.incoming.length} / ${rels.outgoing.length}` }
          ],
    depth: String(localDepth),
    depthOptions
  }
}

export default defineHelper({})
