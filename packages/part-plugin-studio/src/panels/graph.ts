/**
 * Studio relationship graph panel adapter (`panels/graph.ts`): Delegates directly to
 * `@migaia/part-host`'s canonical `query*` functions so the editor graph panel and CLI/MCP always
 * return identical query answers, and extracts clickable canvas node targets for highlight sync.
 */
import {
  queryContext,
  queryImpact,
  queryOverview,
  queryPart,
  queryResource,
  queryStore,
  resolvePartDisplayInfo,
  type IGraph
} from '@migaia/part-host'

/** Supported entity query kinds in the Studio relationship graph panel. */
export type IGraphPanelQueryKind = 'store' | 'part' | 'resource' | 'context' | 'impact' | 'overview'

/** One clickable canvas node target extracted from a graph query result. */
export type IGraphHighlightTarget = {
  readonly graphKey: string
  readonly pageId: string
  readonly nodeId: string
  readonly label?: string
  readonly via?: string
}

/** Combined graph query view pairing raw `@migaia/part-host` query output with canvas targets. */
export type IGraphPanelQueryResult = {
  readonly kind: IGraphPanelQueryKind
  readonly targetId: string
  readonly targetTitle?: string
  readonly raw: unknown
  readonly highlightTargets: readonly IGraphHighlightTarget[]
}

/** Parses a graph key of the form `node:<page>/<nodeId>` into `{ pageId, nodeId }`. */
export function parseGraphNodeKey(
  key: string
): { readonly pageId: string; readonly nodeId: string } | undefined {
  if (!key.startsWith('node:')) return undefined
  /** Payload after the `node:` prefix. */
  const rest = key.slice(5)
  /** Separator between page id and node id. */
  const slash = rest.indexOf('/')
  if (slash <= 0 || slash >= rest.length - 1) return undefined
  return { pageId: rest.slice(0, slash), nodeId: rest.slice(slash + 1) }
}

/** Extracts deduplicated canvas node highlight targets from a `queryStore` answer in O(N). */
function extractStoreHighlightTargets(
  result: ReturnType<typeof queryStore>
): readonly IGraphHighlightTarget[] {
  /** Deduplicated targets keyed by graph key. */
  const seen = new Set<string>()
  /** Ordered canvas highlight targets. */
  const targets: IGraphHighlightTarget[] = []
  for (const edge of result.readers) {
    const parsed = parseGraphNodeKey(edge.from)
    if (parsed === undefined || seen.has(edge.from)) continue
    seen.add(edge.from)
    targets.push({
      graphKey: edge.from,
      pageId: parsed.pageId,
      nodeId: parsed.nodeId,
      label: edge.label,
      via: 'via' in edge && typeof edge.via === 'string' ? edge.via : undefined
    })
  }
  return targets
}

/** Extracts canvas highlight targets from a `queryPart` answer in O(N). */
function extractPartHighlightTargets(
  result: ReturnType<typeof queryPart>
): readonly IGraphHighlightTarget[] {
  if (result === undefined) return []
  const seen = new Set<string>()
  const targets: IGraphHighlightTarget[] = []
  for (const inst of result.instances) {
    const parsed = parseGraphNodeKey(inst.key)
    if (parsed === undefined || seen.has(inst.key)) continue
    seen.add(inst.key)
    targets.push({ graphKey: inst.key, pageId: parsed.pageId, nodeId: parsed.nodeId })
  }
  return targets
}

/** Resolves the declared localized title of `kind:targetId` from `graph.nodes`, or `undefined`. */
function resolveGraphTargetTitle(
  graph: IGraph,
  kind: IGraphPanelQueryKind,
  targetId: string,
  locale: 'en' | 'zh'
): string | undefined {
  const key = `${kind}:${targetId}`
  const node = graph.nodes.find((n) => n.key === key || (n.kind === kind && n.id === targetId))
  if (node === undefined) return undefined
  const resolved = resolvePartDisplayInfo({ id: node.id, title: node.title }, locale)
  return resolved.hasTitle ? resolved.label : undefined
}

/**
 * Executes a relationship graph query using `@migaia/part-host`'s canonical `query*` functions and
 * returns both the unmodified raw result and canvas-highlightable node targets.
 */
export function queryGraphPanel(
  graph: IGraph,
  kind: IGraphPanelQueryKind,
  targetId: string,
  locale: 'en' | 'zh' = 'en'
): IGraphPanelQueryResult {
  const targetTitle = resolveGraphTargetTitle(graph, kind, targetId, locale)
  const titleField = targetTitle === undefined ? {} : { targetTitle }
  if (kind === 'store') {
    const raw = queryStore(graph, targetId)
    return {
      kind,
      targetId,
      ...titleField,
      raw,
      highlightTargets: extractStoreHighlightTargets(raw)
    }
  }
  if (kind === 'part') {
    const raw = queryPart(graph, targetId)
    return {
      kind,
      targetId,
      ...titleField,
      raw,
      highlightTargets: extractPartHighlightTargets(raw)
    }
  }
  if (kind === 'resource') {
    const raw = queryResource(graph, targetId)
    const targets: IGraphHighlightTarget[] = []
    for (const entry of raw?.nodes ?? []) {
      const parsed = parseGraphNodeKey(entry.node.key)
      if (parsed !== undefined) {
        targets.push({
          graphKey: entry.node.key,
          pageId: parsed.pageId,
          nodeId: parsed.nodeId,
          label: entry.label
        })
      }
    }
    return { kind, targetId, ...titleField, raw, highlightTargets: targets }
  }
  if (kind === 'context') {
    return {
      kind,
      targetId,
      ...titleField,
      raw: queryContext(graph, targetId),
      highlightTargets: []
    }
  }
  if (kind === 'impact') {
    return {
      kind,
      targetId,
      ...titleField,
      raw: queryImpact(graph, targetId),
      highlightTargets: []
    }
  }
  return { kind: 'overview', targetId, raw: queryOverview(graph), highlightTargets: [] }
}
