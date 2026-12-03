/** Pure unused-library-part filter for the Project Map graph view. */
import { defineHelper } from '@migaia/part-host'
import type { IGraph3dData, IGraph3dNode } from '@migaia/part-plugin-graphics'

/** Filters unused library parts (0-degree `part` nodes) when `showUnused` is false. */
export function filterUnusedParts(graph: IGraph3dData, showUnused: boolean) {
  const connected = new Set<string>()
  for (const edge of graph.edges) {
    connected.add(edge.from)
    connected.add(edge.to)
  }
  let unusedCount = 0
  const nodes: IGraph3dNode[] = []
  for (const node of graph.nodes) {
    const isUnusedLibPart = node.kind === 'part' && !connected.has(node.id)
    if (isUnusedLibPart) unusedCount += 1
    if (showUnused || !isUnusedLibPart) nodes.push(node)
  }
  const kept = new Set(nodes.map((node) => node.id))
  const edges = graph.edges.filter((edge) => kept.has(edge.from) && kept.has(edge.to))
  return { graph: { nodes, edges }, unusedCount }
}

export default defineHelper({})
