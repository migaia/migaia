/** Pure Obsidian-style selected-node inspector projector for `project-map-view`. */
import {
  defineHelper,
  editorTarget,
  normalizeUiLocale,
  resolvePartDisplayInfo,
  type ILocalizedText
} from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'
import { govKindLabel } from './gov-labels.ts'
import type { IProjectMapNodeMeta } from './map-graph.ts'
import { buildMapDepthOptions, resolveNodeLocation } from './map-inspector-fields.ts'
import { buildMapRelations } from './map-relations.ts'
import { CONSOLE_DEFAULT_LOCALE } from './preferences.ts'

/** Projects the details of the selected map item. */
export function buildMapInspector(
  graph: IGraph3dData,
  selectedId: string,
  detailRaw: unknown,
  localDepth: number,
  locale: string,
  metaById?: ReadonlyMap<string, IProjectMapNodeMeta>
) {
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
  /** Source file and line; the contract's own path rows would repeat it. */
  const location = resolveNodeLocation(dn, matches)
  /** Canonical address of the item. */
  const address =
    (matches && typeof dn.address === 'string' ? dn.address : node?.address) ?? selectedId
  return {
    kindLabel: govKindLabel(locale, rawKind),
    title: resolved.label,
    titleMono: !resolved.hasTitle,
    address,
    opensInEditor: editorTarget(address) !== undefined,
    location,
    description: resolved.description || undefined,
    ...rels,
    contractRows:
      location === undefined
        ? rels.contractRows
        : rels.contractRows.filter((row) => row.id !== 'path' && row.id !== 'file'),
    depth: String(localDepth),
    depthOptions: buildMapDepthOptions(locale)
  }
}

export default defineHelper({})
