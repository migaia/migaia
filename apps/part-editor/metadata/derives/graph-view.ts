/**
 * Graph tab projection: builds queryable unit options and formats the O(V+E)
 * neighbourhood report (reads/writes/dependents) for the selected unit.
 */
import { defineDerive } from '@migaia/part-host'
import type { IGraphTargetOption, IState } from '../types.ts'

/** Projects graph target options and formatted neighbourhood output. */
export function computeGraphView(stores: {
  readonly project: { readonly state: IState | undefined }
  readonly ui: { readonly queryKind: string; readonly queryId: string }
}) {
  const graph = stores.project.state?.graph
  const { queryKind, queryId } = stores.ui
  if (!graph) {
    return {
      targets: [] as IGraphTargetOption[],
      selectedValue: '',
      outputText: '(loading graph…)'
    }
  }

  const targets: IGraphTargetOption[] = []
  const nodeByKey = new Map<string, (typeof graph.nodes)[number]>()
  for (const n of graph.nodes) {
    nodeByKey.set(n.key, n)
    if (n.kind !== 'node') targets.push({ value: `${n.kind}:${n.id}`, label: `${n.kind}:${n.id}` })
  }

  const key = `${queryKind}:${queryId}`
  const selected = nodeByKey.get(key)
  if (!selected) {
    const first = targets[0]
    return {
      targets,
      selectedValue: first?.value ?? '',
      outputText: `Not found: ${key}`
    }
  }

  const outEdges = graph.edges.filter((e) => e.from === key)
  const inEdges = graph.edges.filter((e) => e.to === key)
  const lines = [
    `${selected.kind} "${selected.id}"  (${selected.path}${selected.material ? ` · ${selected.material}` : ''})`,
    '',
    `Outgoing (${outEdges.length}):`,
    ...(outEdges.length > 0 ? outEdges.map((e) => `  --[${e.type}${e.label ? `:${e.label}` : ''}]--> ${e.to}`) : ['  (none)']),
    '',
    `Incoming (${inEdges.length}):`,
    ...(inEdges.length > 0 ? inEdges.map((e) => `  <--[${e.type}${e.label ? `:${e.label}` : ''}]-- ${e.from}`) : ['  (none)'])
  ]

  return {
    targets,
    selectedValue: key,
    outputText: lines.join('\n')
  }
}

export default defineDerive({
  reads: ['project.state', 'ui.queryKind', 'ui.queryId'],
  compute: 'computeGraphView'
})
