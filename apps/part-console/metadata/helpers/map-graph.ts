/** Pure 3D/2D metadata graph normalizer for `project-map-view`. */
import { defineHelper, resolvePartDisplayInfo, type ILocalizedText } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dEdge, IGraph3dNode } from '@migaia/part-plugin-graphics'
import { CONSOLE_DEFAULT_LOCALE, type ConsoleLocale } from './preferences.ts'

/** Resolved display metadata for one graph node, preserving raw id and title presence. */
export type IProjectMapNodeMeta = {
  readonly rawId: string
  readonly label: string
  readonly hasTitle: boolean
  readonly rawTitle?: ILocalizedText
  readonly rawDesc?: ILocalizedText
}

/** Normalizes raw graph payload from `catalog.projectMap` into typed `IGraph3dData` and node meta. */
export function parseProjectGraphWithMeta(
  raw: unknown,
  locale: ConsoleLocale = CONSOLE_DEFAULT_LOCALE
): { readonly graph: IGraph3dData; readonly metaById: ReadonlyMap<string, IProjectMapNodeMeta> } {
  const obj = raw as
    | { readonly nodes?: readonly unknown[]; readonly edges?: readonly unknown[] }
    | null
    | undefined
  const rawNodes = Array.isArray(obj?.nodes) ? obj.nodes : []
  const rawEdges = Array.isArray(obj?.edges) ? obj.edges : []
  let maxAbs = 0
  for (const item of rawNodes) {
    const rec = item as Record<string, unknown>
    if (typeof rec.x === 'number') maxAbs = Math.max(maxAbs, Math.abs(rec.x))
    if (typeof rec.y === 'number') maxAbs = Math.max(maxAbs, Math.abs(rec.y))
    if (typeof rec.z === 'number') maxAbs = Math.max(maxAbs, Math.abs(rec.z))
  }
  const useCoords = maxAbs > 15
  const nodes: IGraph3dNode[] = []
  const metaById = new Map<string, IProjectMapNodeMeta>()
  for (const item of rawNodes) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : typeof rec.key === 'string' ? rec.key : ''
    if (id === '') continue
    const rawId = typeof rec.label === 'string' && rec.label.trim() !== '' ? rec.label.trim() : id
    const rawTitle = rec.title as ILocalizedText | undefined
    const rawDesc = rec.description as ILocalizedText | undefined
    const resolved = resolvePartDisplayInfo(
      { id: rawId, title: rawTitle, description: rawDesc },
      locale
    )
    metaById.set(id, {
      rawId,
      label: resolved.label,
      hasTitle: resolved.hasTitle,
      rawTitle,
      rawDesc
    })
    nodes.push({
      id,
      kind: typeof rec.kind === 'string' ? rec.kind : 'part',
      label: resolved.label,
      ...(typeof rec.address === 'string' ? { address: rec.address } : {}),
      ...(useCoords && typeof rec.x === 'number' ? { x: rec.x } : {}),
      ...(useCoords && typeof rec.y === 'number' ? { y: rec.y } : {}),
      ...(useCoords && typeof rec.z === 'number' ? { z: rec.z } : {})
    })
  }
  const edges: IGraph3dEdge[] = []
  for (const item of rawEdges) {
    const rec = item as Record<string, unknown>
    const from =
      typeof rec.from === 'string' ? rec.from : typeof rec.source === 'string' ? rec.source : ''
    const to =
      typeof rec.to === 'string' ? rec.to : typeof rec.target === 'string' ? rec.target : ''
    if (from === '' || to === '') continue
    edges.push({ from, to, kind: typeof rec.kind === 'string' ? rec.kind : 'uses' })
  }
  return { graph: { nodes, edges }, metaById }
}

/** Normalizes raw graph payload from `catalog.projectMap` into typed `IGraph3dData`. */
export function parseProjectGraph(
  raw: unknown,
  locale: ConsoleLocale = CONSOLE_DEFAULT_LOCALE
): IGraph3dData {
  return parseProjectGraphWithMeta(raw, locale).graph
}

export default defineHelper({})
