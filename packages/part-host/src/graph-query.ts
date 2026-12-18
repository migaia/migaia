/**
 * Linear-time O(V+E) relationship graph queries (`framework/graph-query.ts`): `overview`, `node`,
 * `part`, `resource`, `store`, `event`, `trace`, `impact`, `context`.
 */
import type { ILocalizedText } from './define.ts'
import { nodeKey, type IEdge, type IGraph, type IGraphNode } from './graph-types.ts'
import { unitKey } from './scan-types.ts'

/** Pre-built O(V+E) adjacency indexes over `IGraph` for linear-time Agent & developer queries. */
type IGraphIndex = {
  readonly byKey: ReadonlyMap<string, IGraphNode>
  readonly out: ReadonlyMap<string, readonly IEdge[]>
  readonly inc: ReadonlyMap<string, readonly IEdge[]>
}

/** Builds O(V+E) node and adjacency maps once per query. */
function indexGraph(graph: IGraph): IGraphIndex {
  /** Node lookup by graph key. */
  const byKey = new Map<string, IGraphNode>()
  /** Outgoing adjacency lists by source key. */
  const out = new Map<string, IEdge[]>()
  /** Incoming adjacency lists by target key. */
  const inc = new Map<string, IEdge[]>()
  for (const n of graph.nodes) byKey.set(n.key, n)
  for (const e of graph.edges) {
    const outList = out.get(e.from)
    if (outList) outList.push(e)
    else out.set(e.from, [e])
    const incList = inc.get(e.to)
    if (incList) incList.push(e)
    else inc.set(e.to, [e])
  }
  return { byKey, out, inc }
}

/** Formats a node reference with its localized title/description, path, origin, and exported symbol. */
function describeNode(idx: IGraphIndex, key: string) {
  /** Indexed graph node, if present. */
  const n = idx.byKey.get(key)
  return n
    ? {
        key: n.key,
        kind: n.kind,
        id: n.id,
        ...(n.title === undefined ? {} : { title: n.title }),
        ...(n.description === undefined ? {} : { description: n.description }),
        path: n.path,
        ...(n.loc ? { loc: n.loc } : {}),
        ...(n.origin ? { origin: n.origin } : {}),
        ...(n.source ? { source: n.source } : {}),
        ...(n.version ? { version: n.version } : {}),
        ...(n.material ? { material: n.material } : {}),
        ...(n.propSpec === undefined ? {} : { propSpec: n.propSpec }),
        ...(n.slots === undefined ? {} : { slots: n.slots })
      }
    : { key }
}

/** Full-app point/line/surface overview for Agent cold-start comprehension. */
export function queryOverview(graph: IGraph) {
  /** Units grouped by kind. */
  const pointsByKind: Record<
    string,
    {
      id: string
      title?: ILocalizedText
      description?: ILocalizedText
      path: string
      material?: string
      origin?: string
    }[]
  > = {}
  /** Page ids in declaration order. */
  const pages: string[] = []
  /** Context ids in declaration order. */
  const contexts: string[] = []
  /** Count of page-tree node entries. */
  let pageNodeCount = 0
  for (const n of graph.nodes) {
    if (n.kind === 'node') {
      pageNodeCount += 1
      continue
    }
    if (n.kind === 'page') pages.push(n.id)
    if (n.kind === 'context') contexts.push(n.id)
    const bucket = pointsByKind[n.kind] ?? (pointsByKind[n.kind] = [])
    bucket.push({
      id: n.id,
      ...(n.title === undefined ? {} : { title: n.title }),
      ...(n.description === undefined ? {} : { description: n.description }),
      path: n.path,
      ...(n.material ? { material: n.material } : {}),
      ...(n.origin ? { origin: n.origin } : {})
    })
  }
  /** Edge counts keyed by edge type. */
  const edgeCounts: Record<string, number> = {}
  for (const e of graph.edges) edgeCounts[e.type] = (edgeCounts[e.type] ?? 0) + 1
  return {
    summary: {
      totalNodes: graph.nodes.length,
      pageNodes: pageNodeCount,
      totalEdges: graph.edges.length,
      problems: graph.problems.length
    },
    surfaces: { pages, contexts },
    lines: edgeCounts,
    points: pointsByKind,
    ...(graph.problems.length > 0 ? { problems: graph.problems } : {})
  }
}

/** Point localization for one page node (part source, reads, hooks, cells, i18n, and events). */
export function queryNode(graph: IGraph, page: string, nodeId: string) {
  const idx = indexGraph(graph)
  const key = nodeKey(page, nodeId)
  if (!idx.byKey.has(key)) return undefined
  const outgoing = idx.out.get(key) ?? []
  const partEdge = outgoing.find((e) => e.type === 'instance-of')
  const reads = outgoing.filter((e) => e.type === 'reads')
  /** Transitive store reads reached through derives or contexts. */
  const indirectStores: {
    readonly via: string
    readonly target: ReturnType<typeof describeNode>
    readonly label?: string
  }[] = []
  for (const e of reads) {
    if (!e.to.startsWith('derive:') && !e.to.startsWith('context:')) continue
    for (const d of idx.out.get(e.to) ?? []) {
      if (d.type === 'reads')
        indirectStores.push({ via: e.to, target: describeNode(idx, d.to), label: d.label })
    }
  }
  /** Indexed page or layout node. */
  const graphNode = idx.byKey.get(key)
  return {
    node: describeNode(idx, key),
    part: partEdge ? describeNode(idx, partEdge.to) : undefined,
    ...(graphNode?.props === undefined ? {} : { props: graphNode.props }),
    ...(graphNode?.layout === undefined ? {} : { layout: graphNode.layout }),
    ...(graphNode?.agentEvents === undefined
      ? {}
      : {
          agent: {
            events: graphNode.agentEvents,
            ...(graphNode.agentDescribe === undefined ? {} : { describe: graphNode.agentDescribe })
          }
        }),
    providesContext: outgoing
      .filter((e) => e.type === 'provides')
      .map((e) => describeNode(idx, e.to)),
    reads: reads.map((e) => ({ prop: e.label, target: describeNode(idx, e.to) })),
    indirectStores,
    hooks: outgoing
      .filter((e) => e.type === 'uses-hook')
      .map((e) => ({ as: e.label, hook: describeNode(idx, e.to) })),
    cells: outgoing
      .filter((e) => e.type === 'uses-cell')
      .map((e) => ({ column: e.label, part: describeNode(idx, e.to) })),
    i18n: outgoing
      .filter((e) => e.type === 'uses-i18n')
      .map((e) => ({ prop: e.label, messages: describeNode(idx, e.to) })),
    events: outgoing
      .filter((e) => e.type === 'handled-by' || e.type === 'writes')
      .map((e) => ({ event: e.label, kind: e.type, target: describeNode(idx, e.to) }))
  }
}

/**
 * Component point localization: where a part is defined, instantiated, or used as a custom/template
 * cell.
 */
export function queryPart(graph: IGraph, partId: string) {
  const idx = indexGraph(graph)
  const key = unitKey('part', partId)
  if (!idx.byKey.has(key)) return undefined
  const incoming = idx.inc.get(key) ?? []
  return {
    part: describeNode(idx, key),
    instances: incoming
      .filter((e) => e.type === 'instance-of')
      .map((e) => describeNode(idx, e.from)),
    usedAsCellIn: incoming
      .filter((e) => e.type === 'uses-cell')
      .map((e) => ({ column: e.label, owner: describeNode(idx, e.from) }))
  }
}

/**
 * Operations of resource `key` in declaration order: name, node key, kind and material, plus the
 * fold, transport and invalidated tags of a stream.
 */
function resourceOperations(idx: IGraphIndex, key: string) {
  /** Operation entries. */
  const operations: {
    readonly op: string
    readonly key: string
    readonly opKind?: string
    readonly material?: string
    readonly fold?: string
    readonly transport?: string
    readonly invalidatesTags?: readonly string[]
  }[] = []
  for (const e of idx.out.get(key) ?? []) {
    if (e.type !== 'has-operation') continue
    /** Operation node. */
    const n = idx.byKey.get(e.to)
    if (n === undefined) continue
    operations.push({
      op: e.label ?? n.id,
      key: n.key,
      ...(n.opKind === undefined ? {} : { opKind: n.opKind }),
      ...(n.material === undefined ? {} : { material: n.material }),
      ...(n.fold === undefined ? {} : { fold: n.fold }),
      ...(n.transport === undefined ? {} : { transport: n.transport }),
      ...(n.invalidatesTags === undefined ? {} : { invalidatesTags: n.invalidatesTags })
    })
  }
  return operations
}

/**
 * Resource query (`graph resource <id>`): lists the resource's operations, every effect calling it
 * and every node reading it.
 */
export function queryResource(graph: IGraph, resourceId: string) {
  const idx = indexGraph(graph)
  const key = unitKey('resource', resourceId)
  if (!idx.byKey.has(key)) return undefined
  const incoming = idx.inc.get(key) ?? []
  /** Effects invoking operations on this resource. */
  const effects: {
    readonly effect: ReturnType<typeof describeNode>
    readonly triggeredBy: readonly IEdge[]
  }[] = []
  /** Page nodes reading snapshots or progress from this resource. */
  const nodes: { readonly node: ReturnType<typeof describeNode>; readonly label?: string }[] = []
  for (const e of incoming) {
    if (e.type === 'calls') {
      effects.push({
        effect: describeNode(idx, e.from),
        triggeredBy: (idx.inc.get(e.from) ?? []).filter(
          (t) => t.type === 'handled-by' || t.type === 'on-mount'
        )
      })
    } else if (e.type === 'reads') {
      nodes.push({ node: describeNode(idx, e.from), ...(e.label ? { label: e.label } : {}) })
    }
  }
  return {
    resource: describeNode(idx, key),
    operations: resourceOperations(idx, key),
    effects,
    nodes
  }
}

/** Answer of a store query: source node metadata, direct and indirect readers, and writers. */
export function queryStore(graph: IGraph, store: string) {
  const idx = indexGraph(graph)
  const target = `store:${store}`
  const direct = (idx.inc.get(target) ?? []).filter((e) => e.type === 'reads')
  /** Indirect read edges through derives or contexts. */
  const indirect: (IEdge & { readonly via: string })[] = []
  for (const e of direct) {
    if (!e.from.startsWith('derive:') && !e.from.startsWith('context:')) continue
    for (const r of idx.inc.get(e.from) ?? []) {
      if (r.type === 'reads') indirect.push({ ...r, via: e.from })
    }
  }
  const writers = (idx.inc.get(target) ?? [])
    .filter((e) => e.type === 'writes')
    .map((w) => describeWriter(idx, w))
  return {
    store: target,
    node: describeNode(idx, target),
    readers: [...direct, ...indirect],
    writers
  }
}

/**
 * Describes one store writer: an event step on a node, or an effect with the events and mounts that
 * trigger it.
 */
function describeWriter(idx: ReturnType<typeof indexGraph>, w: IEdge) {
  if (w.from.startsWith('node:')) return { effect: `${w.from} (event step)`, triggeredBy: [w] }
  /** Edges that run the writing effect. */
  const triggeredBy: IEdge[] = []
  for (const e of idx.inc.get(w.from) ?? [])
    if (e.type === 'handled-by' || e.type === 'on-mount') triggeredBy.push(e)
  return { effect: w.from, triggeredBy }
}

/** Answer of an event query: all effects and direct store writes wired to `page/node.event`. */
export function queryEvent(graph: IGraph, page: string, node: string, event: string) {
  const idx = indexGraph(graph)
  const from = nodeKey(page, node)
  const outgoing = idx.out.get(from) ?? []
  const effectEdges = outgoing.filter((e) => e.type === 'handled-by' && e.label === event)
  const writeEdges = outgoing.filter(
    (e) => e.type === 'writes' && e.label?.startsWith(`${event} →`)
  )
  if (effectEdges.length === 0 && writeEdges.length === 0) return undefined
  return {
    event: `${from}.${event}`,
    effects: effectEdges.map((e) => ({
      effect: describeNode(idx, e.to),
      touches: idx.out.get(e.to) ?? []
    })),
    directWrites: writeEdges.map((e) => ({ store: describeNode(idx, e.to), detail: e.label }))
  }
}

/** Key of the page, fragment or layout whose tree holds node `key`. */
function treeOfNode(key: string): string {
  /** Tree part of `node:<tree>/<node>`. */
  const tree = key.slice(key.indexOf(':') + 1, key.indexOf('/'))
  return tree.includes(':') ? tree : `page:${tree}`
}

/**
 * Ids of the pages that show any of `nodeKeys`: directly, through fragments at any depth, or as
 * part of their layout.
 */
function pagesShowing(idx: IGraphIndex, nodeKeys: readonly string[]): readonly string[] {
  /** Trees reached so far, in order; the walk appends their users. */
  const trees = new Set(nodeKeys.map(treeOfNode))
  for (const tree of trees)
    for (const edge of idx.inc.get(tree) ?? []) {
      if (edge.type === 'uses-fragment') trees.add(treeOfNode(edge.from))
      if (edge.type === 'uses-layout') trees.add(edge.from)
    }
  return [...trees]
    .filter((tree) => tree.startsWith('page:'))
    .map((tree) => tree.slice('page:'.length))
}

/**
 * End-to-end causal trace (`line → surface`) from a UI event through effects, stores, and affected
 * nodes.
 */
export function queryTrace(graph: IGraph, page: string, node: string, event: string) {
  const idx = indexGraph(graph)
  const from = nodeKey(page, node)
  const outgoing = idx.out.get(from) ?? []
  const effectEdges = outgoing.filter((e) => e.type === 'handled-by' && e.label === event)
  const directWrites = outgoing.filter(
    (e) => e.type === 'writes' && e.label?.startsWith(`${event} →`)
  )
  if (effectEdges.length === 0 && directWrites.length === 0) return undefined

  const touchedStores = new Set<string>()
  const touchedResources = new Set<string>()
  const effects = effectEdges.map((e) => traceEffect(idx, e.to, touchedStores, touchedResources))
  for (const w of directWrites) touchedStores.add(w.to)

  const queue: string[] = [...touchedStores, ...touchedResources]
  const seen = new Set<string>(queue)
  const affectedDerives: ReturnType<typeof describeNode>[] = []
  const affectedContexts: ReturnType<typeof describeNode>[] = []
  const affectedNodes: {
    readonly node: ReturnType<typeof describeNode>
    readonly prop?: string
    readonly via: string
  }[] = []

  for (let head = 0; head < queue.length; head += 1) {
    const current = queue[head]
    for (const incEdge of idx.inc.get(current) ?? []) {
      if (incEdge.type !== 'reads') continue
      if (incEdge.from.startsWith('node:')) {
        affectedNodes.push({
          node: describeNode(idx, incEdge.from),
          prop: incEdge.label,
          via: current
        })
      } else if (!seen.has(incEdge.from)) {
        seen.add(incEdge.from)
        queue.push(incEdge.from)
        if (incEdge.from.startsWith('derive:'))
          affectedDerives.push(describeNode(idx, incEdge.from))
        else if (incEdge.from.startsWith('context:'))
          affectedContexts.push(describeNode(idx, incEdge.from))
      }
    }
  }

  return {
    trigger: { node: describeNode(idx, from), event },
    effects,
    directWrites: directWrites.map((w) => ({ store: describeNode(idx, w.to), label: w.label })),
    mutatedStores: [...touchedStores].map((k) => describeNode(idx, k)),
    calledResources: [...touchedResources].map((k) => describeNode(idx, k)),
    affectedDerives,
    affectedContexts,
    affectedPages: pagesShowing(
      idx,
      affectedNodes.map((entry) => entry.node.key)
    ),
    affectedNodes
  }
}

/** Blast-radius impact surface (`impact <kind:id>`) via reverse-BFS over incoming edges. */
export function queryImpact(graph: IGraph, targetKey: string) {
  const idx = indexGraph(graph)
  if (!idx.byKey.has(targetKey)) return undefined
  const seen = new Set<string>([targetKey])
  const queue: {
    readonly key: string
    readonly depth: number
    readonly via?: string
    readonly edgeType?: string
  }[] = [{ key: targetKey, depth: 0 }]
  const direct: {
    readonly unit: ReturnType<typeof describeNode>
    readonly edge: string
    readonly label?: string
  }[] = []
  const transitive: {
    readonly unit: ReturnType<typeof describeNode>
    readonly depth: number
    readonly via: string
    readonly edge: string
  }[] = []

  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head]
    for (const e of idx.inc.get(cur.key) ?? []) {
      if (cur.depth === 0)
        direct.push({
          unit: describeNode(idx, e.from),
          edge: e.type,
          ...(e.label ? { label: e.label } : {})
        })
      if (seen.has(e.from)) continue
      seen.add(e.from)
      const nextDepth = cur.depth + 1
      if (nextDepth > 1)
        transitive.push({
          unit: describeNode(idx, e.from),
          depth: nextDepth,
          via: cur.key,
          edge: e.type
        })
      queue.push({ key: e.from, depth: nextDepth, via: cur.key, edgeType: e.type })
    }
  }
  return {
    target: describeNode(idx, targetKey),
    directCount: direct.length,
    transitiveCount: transitive.length,
    direct,
    transitive
  }
}

/** Answer of a context query: who provides it, its fields' stores, and who consumes it. */
export function queryContext(graph: IGraph, context: string) {
  const idx = indexGraph(graph)
  const key = `context:${context}`
  return {
    context: describeNode(idx, key),
    providers: (idx.inc.get(key) ?? [])
      .filter((e) => e.type === 'provides')
      .map((e) => describeNode(idx, e.from)),
    fields: (idx.out.get(key) ?? []).filter((e) => e.type === 'reads'),
    consumers: (idx.inc.get(key) ?? []).filter((e) => e.type === 'reads')
  }
}

/**
 * Describes one effect's reads/writes/calls in one pass and records the stores and resources it
 * touches.
 */
function traceEffect(
  idx: ReturnType<typeof indexGraph>,
  effectKey: string,
  touchedStores: Set<string>,
  touchedResources: Set<string>
) {
  /** Described targets grouped by edge type. */
  const reads: ReturnType<typeof describeNode>[] = []
  const writes: ReturnType<typeof describeNode>[] = []
  const calls: ReturnType<typeof describeNode>[] = []
  for (const oe of idx.out.get(effectKey) ?? []) {
    if (oe.type === 'reads') reads.push(describeNode(idx, oe.to))
    else if (oe.type === 'writes') {
      writes.push(describeNode(idx, oe.to))
      if (oe.to.startsWith('store:')) touchedStores.add(oe.to)
    } else if (oe.type === 'calls') {
      calls.push(describeNode(idx, oe.to))
      if (oe.to.startsWith('resource:')) touchedResources.add(oe.to)
    }
  }
  return { effect: describeNode(idx, effectKey), reads, writes, calls }
}
