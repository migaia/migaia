/** Pure 3D/2D metadata graph normalizer and unused-library-part filter for `project-map-view`. */
import { defineHelper, resolvePartDisplayInfo } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dEdge, IGraph3dNode } from '@migaia/part-plugin-graphics'

const STRIP_PREFIXES = new Set([
  'page', 'store', 'derive', 'effect', 'resource', 'model', 'part',
  'layout', 'fragment', 'hook', 'helper', 'theme', 'messages', 'errors'
])

/** Strips technical `kind:` prefix and resolves human display label via `resolvePartDisplayInfo`. */
function humanNodeLabel(rawLabel: string, id: string, locale: 'zh' | 'en' = 'zh'): string {
  const base = rawLabel.trim() !== '' ? rawLabel.trim() : id
  const idx = base.indexOf(':')
  const cleanId =
    idx > 0 && idx < base.length - 1 && STRIP_PREFIXES.has(base.slice(0, idx))
      ? base.slice(idx + 1)
      : base
  return resolvePartDisplayInfo({ id: cleanId, title: rawLabel.trim() || undefined }, locale).label
}

/** Normalizes raw graph payload from `catalog.projectMap` into typed `IGraph3dData`. */
export function parseProjectGraph(raw: unknown): IGraph3dData {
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
  for (const item of rawNodes) {
    const rec = item as Record<string, unknown>
    const id = typeof rec.id === 'string' ? rec.id : typeof rec.key === 'string' ? rec.key : ''
    if (id === '') continue
    const rawLabel = typeof rec.label === 'string' ? rec.label : ''
    const label = humanNodeLabel(rawLabel, id)
    nodes.push({
      id,
      kind: typeof rec.kind === 'string' ? rec.kind : 'part',
      label,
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
  return { nodes, edges }
}

/** Filters unused library parts (0-degree `part` nodes) when `showUnused` is false. */
export function filterUnusedParts(graph: IGraph3dData, showUnused: boolean) {
  const connected = new Set<string>()
  for (const e of graph.edges) {
    connected.add(e.from)
    connected.add(e.to)
  }
  let unusedCount = 0
  const nodes: IGraph3dNode[] = []
  for (const n of graph.nodes) {
    const isUnusedLibPart = n.kind === 'part' && !connected.has(n.id)
    if (isUnusedLibPart) unusedCount += 1
    if (showUnused || !isUnusedLibPart) nodes.push(n)
  }
  const kept = new Set(nodes.map((n) => n.id))
  const edges = graph.edges.filter((e) => kept.has(e.from) && kept.has(e.to))
  return { graph: { nodes, edges }, unusedCount }
}

export default defineHelper({})
