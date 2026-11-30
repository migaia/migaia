/** Pure Obsidian-style node inspector projector for `project-map-view` (works for every node kind). */
import { defineHelper } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import type { ITianshuSegmentOption } from '@migaia/part-plugin-shadcn'
import { buildMapRelations } from './map-relations.ts'
import { tConsole } from '../messages/console.ts'

/** Projects the Obsidian-style inspector model for any selected graph node kind. */
export function buildMapInspector(
  graph: IGraph3dData,
  selectedId: string,
  detailRaw: unknown,
  localDepth: number,
  locale: string
) {
  const nodeById = new Map<string, IGraph3dNode>()
  for (const n of graph.nodes) nodeById.set(n.id, n)
  const node = nodeById.get(selectedId)
  const detail = detailRaw as Record<string, unknown> | null | undefined
  const dn = (detail?.node ?? detail) as Record<string, unknown> | null | undefined
  const matches =
    dn != null && (String(dn.id ?? '') === selectedId || String(dn.address ?? '') === selectedId)
  const loc = matches
    ? (dn.loc as { readonly file?: string; readonly line?: number } | undefined)
    : undefined
  const file =
    typeof loc?.file === 'string'
      ? loc.file
      : matches && typeof dn.file === 'string'
        ? dn.file
        : undefined
  const line =
    typeof loc?.line === 'number'
      ? loc.line
      : matches && typeof dn.line === 'number'
        ? dn.line
        : undefined
  const rawContract = matches
    ? (detail?.contract as Record<string, unknown> | undefined)
    : undefined
  const rels = buildMapRelations(graph, nodeById, selectedId, rawContract)
  const depthOptions: readonly ITianshuSegmentOption[] = [
    { id: '0', label: tConsole(locale, 'map.depthAll') },
    { id: '1', label: '1' },
    { id: '2', label: '2' },
    { id: '3', label: '3' }
  ]
  return {
    kindLabel: (matches && typeof dn.kind === 'string' ? dn.kind : node?.kind) ?? 'part',
    title: (matches && typeof dn.label === 'string' ? dn.label : node?.label) ?? selectedId,
    address: (matches && typeof dn.address === 'string' ? dn.address : node?.address) ?? selectedId,
    location: file !== undefined ? (line !== undefined ? `${file}:${line}` : file) : undefined,
    description: matches && typeof dn.description === 'string' ? dn.description : undefined,
    ...rels,
    depth: String(localDepth),
    depthOptions
  }
}

export default defineHelper({})
