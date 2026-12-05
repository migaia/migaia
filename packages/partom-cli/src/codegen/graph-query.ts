/**
 * CLI graph query dispatcher (`@migaia/partom-cli`): resolves canonical addresses, explicit
 * positional arguments, and unambiguous node/event shorthands for `partom graph <query>`, throwing
 * a coded `part.cli` `USAGE_INVALID` error explaining the expected syntax whenever an argument is
 * missing, ambiguous, or unmatched (never returning `undefined`).
 */
import {
  bindingSourceUnits,
  listBindingSources,
  listStepCatalog,
  projectUnitTypes,
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryResource,
  queryStore,
  queryTrace,
  type IGraph,
  type IProject
} from '@migaia/part-host'
import { PartCliErrorCode } from '../error-code.ts'
import { createPartCliError, PartCliText } from '../errors.ts'

/** Expected argument syntax descriptions per `partom graph <subcommand>`. */
const EXPECTED_SYNTAX: Readonly<Record<string, string>> = {
  node: 'partom graph node <page> <nodeId> (or node:<page>/<nodeId> or unambiguous <nodeId>)',
  part: 'partom graph part <partId>',
  resource: 'partom graph resource <resourceId>',
  store: 'partom graph store <storeId>',
  context: 'partom graph context <contextId>',
  feature: 'partom graph feature <featureId>',
  event:
    'partom graph event <page> <nodeId> <event> (or node:<page>/<nodeId>#on.<event> or unambiguous <nodeId>)',
  trace:
    'partom graph trace <page> <nodeId> <event> (or node:<page>/<nodeId>#on.<event> or unambiguous <nodeId>)',
  impact: 'partom graph impact <kind:id> (e.g. store:filters, part:data-table, node:orders/table)',
  sources: 'partom graph sources <page> <nodeId>'
}

/**
 * Runs `partom graph sources <page> <nodeId>`: the typed sources node `nodeId` of page `page` can
 * bind to, grouped by kind. Throws a coded `USAGE_INVALID` error when an argument is missing or
 * names no page or node.
 */
export function executeSourcesQuery(project: IProject, qArgs: readonly string[]): unknown {
  /** Expected syntax shown in errors. */
  const expected = EXPECTED_SYNTAX.sources as string
  const [pageId = '', nodeId = ''] = qArgs
  if (pageId === '' || nodeId === '') {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryMissingArgs('sources', expected)
    )
  }
  /** Page holding the node. */
  const page = project.pages.find((p) => p.id === pageId)
  /** Source groups, or undefined when the node does not exist. */
  const groups =
    page === undefined
      ? undefined
      : listBindingSources({
          units: bindingSourceUnits(project),
          unitTypes: projectUnitTypes(project),
          page,
          nodeId
        })
  if (groups === undefined) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound('sources', `${pageId} ${nodeId}`, expected)
    )
  }
  return { groups }
}

/** Parsed `(page, nodeId)` node coordinates extracted from a `node:<page>/<id>` graph key. */
type INodeCoord = {
  readonly key: string
  readonly page: string
  readonly nodeId: string
}

/** Parsed `(page, nodeId, event)` trigger coordinates for `event` and `trace` queries. */
type IEventTrigger = {
  readonly address: string
  readonly page: string
  readonly nodeId: string
  readonly event: string
}

/** Parses `node:<page>/<nodeId>` into `{ key, page, nodeId }`, or `undefined` if malformed. */
function splitNodeKey(key: string): INodeCoord | undefined {
  const raw = key.startsWith('node:') ? key.slice(5) : key
  const slash = raw.indexOf('/')
  if (slash <= 0 || slash === raw.length - 1) return undefined
  return {
    key: `node:${raw}`,
    page: raw.slice(0, slash),
    nodeId: raw.slice(slash + 1)
  }
}

/** Finds every page node in `graph` whose leaf `nodeId` equals `nodeId` in O(V). */
function findNodesById(graph: IGraph, nodeId: string): readonly INodeCoord[] {
  /** Matching node coordinates across all pages. */
  const matches: INodeCoord[] = []
  for (const n of graph.nodes) {
    if (n.kind !== 'node') continue
    const coord = splitNodeKey(n.key)
    if (coord !== undefined && coord.nodeId === nodeId) matches.push(coord)
  }
  return matches
}

/** Collects all distinct event names attached to `nodeKeys` in a single O(E) scan. */
function collectNodeEventTriggers(
  graph: IGraph,
  targetNodes: readonly INodeCoord[]
): readonly IEventTrigger[] {
  /** Node coordinate lookup keyed by canonical `node:<page>/<id>`. */
  const byKey = new Map<string, INodeCoord>()
  for (const coord of targetNodes) byKey.set(coord.key, coord)
  /** Deduplicated trigger addresses preserving discovery order. */
  const seen = new Set<string>()
  /** Collected `(page, nodeId, event)` trigger descriptors. */
  const triggers: IEventTrigger[] = []
  for (const edge of graph.edges) {
    const coord = byKey.get(edge.from)
    if (coord === undefined || edge.label === undefined) continue
    /** Extracted event name from a `handled-by` or direct `writes` (`<event> → ...`) edge. */
    let eventName: string | undefined
    if (edge.type === 'handled-by') {
      eventName = edge.label
    } else if (edge.type === 'writes') {
      const arrow = edge.label.indexOf(' →')
      if (arrow > 0) eventName = edge.label.slice(0, arrow)
    }
    if (eventName === undefined || eventName.length === 0) continue
    const address = `${coord.key}#on.${eventName}`
    if (seen.has(address)) continue
    seen.add(address)
    triggers.push({ address, page: coord.page, nodeId: coord.nodeId, event: eventName })
  }
  return triggers
}

/** Parses canonical `node:<page>/<nodeId>#on.<event>` or `<page>/<nodeId>.<event>` shorthand. */
function parseEventAddress(raw: string): IEventTrigger | undefined {
  /** Optional `#on.<event>` marker index. */
  const hashOn = raw.indexOf('#on.')
  if (hashOn > 0 && hashOn + 4 < raw.length) {
    const coord = splitNodeKey(raw.slice(0, hashOn))
    if (coord === undefined) return undefined
    const event = raw.slice(hashOn + 4)
    return { address: `${coord.key}#on.${event}`, page: coord.page, nodeId: coord.nodeId, event }
  }
  const stripped = raw.startsWith('node:') ? raw.slice(5) : raw
  const slash = stripped.indexOf('/')
  if (slash <= 0) return undefined
  const dot = stripped.indexOf('.', slash + 1)
  if (dot <= slash + 1 || dot === stripped.length - 1) return undefined
  const page = stripped.slice(0, slash)
  const nodeId = stripped.slice(slash + 1, dot)
  const event = stripped.slice(dot + 1)
  return { address: `node:${page}/${nodeId}#on.${event}`, page, nodeId, event }
}

/** Queries all graph edges referencing a declared `feature:<id>`. */
function queryFeatureEdges(graph: IGraph, featureId: string) {
  /** Target feature node key. */
  const target = `feature:${featureId}`
  /** Edges referencing this feature. */
  const edges = graph.edges.filter((e) => e.to === target || e.from === target)
  return { feature: featureId, consumers: edges.map((e) => e.from), edges }
}

/** Resolves `partom graph node ...` from explicit args, `node:<page>/<id>`, or unique `<nodeId>`. */
function resolveNodeQuery(graph: IGraph, qArgs: readonly string[]): unknown {
  const expected = EXPECTED_SYNTAX.node
  if (qArgs.length === 0 || qArgs[0].trim().length === 0) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryMissingArgs('node', expected)
    )
  }
  if (qArgs.length >= 2) {
    const hit = queryNode(graph, qArgs[0], qArgs[1])
    if (hit !== undefined) return hit
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound('node', `${qArgs[0]} ${qArgs[1]}`, expected)
    )
  }
  const single = qArgs[0].trim()
  if (single.includes('/')) {
    const coord = splitNodeKey(single)
    const hit = coord !== undefined ? queryNode(graph, coord.page, coord.nodeId) : undefined
    if (hit !== undefined) return hit
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound('node', single, expected)
    )
  }
  /** Nodes across all pages sharing `id === single`. */
  const matches = findNodesById(graph, single)
  if (matches.length === 1) {
    const hit = queryNode(graph, matches[0].page, matches[0].nodeId)
    if (hit !== undefined) return hit
  }
  if (matches.length > 1) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryAmbiguous(
        'node',
        single,
        expected,
        matches.map((m) => `${m.page} ${m.nodeId}`)
      )
    )
  }
  throw createPartCliError(
    PartCliErrorCode.usageInvalid,
    PartCliText.graphQueryNotFound('node', single, expected)
  )
}

/**
 * Resolves `partom graph trace ...` or `partom graph event ...` from explicit `(page, node,
 * event)`, canonical `node:<page>/<node>#on.<event>`, or an unambiguous shorthand node id.
 */
function resolveEventOrTraceQuery(
  graph: IGraph,
  kind: 'trace' | 'event',
  qArgs: readonly string[]
): unknown {
  const expected = EXPECTED_SYNTAX[kind]
  const run = kind === 'trace' ? queryTrace : queryEvent
  if (qArgs.length === 0 || qArgs[0].trim().length === 0) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryMissingArgs(kind, expected)
    )
  }
  if (qArgs.length >= 3) {
    const hit = run(graph, qArgs[0], qArgs[1], qArgs[2])
    if (hit !== undefined) return hit
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound(kind, qArgs.slice(0, 3).join(' '), expected)
    )
  }
  if (qArgs.length === 2) {
    /** Try `<page> <nodeId>` with a unique outgoing event first. */
    const directKey = `node:${qArgs[0]}/${qArgs[1]}`
    const directTriggers = collectNodeEventTriggers(graph, [
      { key: directKey, page: qArgs[0], nodeId: qArgs[1] }
    ])
    if (directTriggers.length === 1) {
      const t = directTriggers[0]
      const hit = run(graph, t.page, t.nodeId, t.event)
      if (hit !== undefined) return hit
    }
    if (directTriggers.length > 1) {
      throw createPartCliError(
        PartCliErrorCode.usageInvalid,
        PartCliText.graphQueryAmbiguous(
          kind,
          `${qArgs[0]} ${qArgs[1]}`,
          expected,
          directTriggers.map((t) => `${t.page} ${t.nodeId} ${t.event}`)
        )
      )
    }
    /** Fall back to `<nodeId> <event>` across all pages. */
    const matchingTriggers = collectNodeEventTriggers(graph, findNodesById(graph, qArgs[0])).filter(
      (t) => t.event === qArgs[1]
    )
    if (matchingTriggers.length === 1) {
      const t = matchingTriggers[0]
      const hit = run(graph, t.page, t.nodeId, t.event)
      if (hit !== undefined) return hit
    }
    if (matchingTriggers.length > 1) {
      throw createPartCliError(
        PartCliErrorCode.usageInvalid,
        PartCliText.graphQueryAmbiguous(
          kind,
          `${qArgs[0]} ${qArgs[1]}`,
          expected,
          matchingTriggers.map((t) => `${t.page} ${t.nodeId} ${t.event}`)
        )
      )
    }
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound(kind, `${qArgs[0]} ${qArgs[1]}`, expected)
    )
  }

  const single = qArgs[0].trim()
  const parsedAddr = parseEventAddress(single)
  if (parsedAddr !== undefined) {
    const hit = run(graph, parsedAddr.page, parsedAddr.nodeId, parsedAddr.event)
    if (hit !== undefined) return hit
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound(kind, single, expected)
    )
  }
  const triggers = collectNodeEventTriggers(graph, findNodesById(graph, single))
  if (triggers.length === 1) {
    const t = triggers[0]
    const hit = run(graph, t.page, t.nodeId, t.event)
    if (hit !== undefined) return hit
  }
  if (triggers.length > 1) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryAmbiguous(
        kind,
        single,
        expected,
        triggers.map((t) => `${t.page} ${t.nodeId} ${t.event}`)
      )
    )
  }
  throw createPartCliError(
    PartCliErrorCode.usageInvalid,
    PartCliText.graphQueryNotFound(kind, single, expected)
  )
}

/** Validates a single-argument query subcommand and throws a coded error when missing or unmatched. */
function resolveSingleArgQuery(
  subcommand: 'part' | 'resource' | 'store' | 'context' | 'feature' | 'impact',
  qArgs: readonly string[],
  execute: (target: string) => unknown
): unknown {
  const expected = EXPECTED_SYNTAX[subcommand]
  const raw = qArgs[0]?.trim() ?? ''
  if (raw.length === 0) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryMissingArgs(subcommand, expected)
    )
  }
  const result = execute(raw)
  if (result === undefined) {
    throw createPartCliError(
      PartCliErrorCode.usageInvalid,
      PartCliText.graphQueryNotFound(subcommand, raw, expected)
    )
  }
  return result
}

/**
 * Executes one `partom graph <subcommand>` query against `graph`. Always returns a
 * JSON-serializable result or throws a coded `part.cli` `USAGE_INVALID` error explaining the
 * expected arguments.
 */
export function executeCliGraphQuery(
  graph: IGraph,
  what: string | undefined,
  qArgs: readonly string[]
): unknown {
  if (what === undefined || what === 'overview') return queryOverview(graph)
  switch (what) {
    case 'node':
      return resolveNodeQuery(graph, qArgs)
    case 'part':
      return resolveSingleArgQuery('part', qArgs, (id) => queryPart(graph, id))
    case 'resource':
      return resolveSingleArgQuery('resource', qArgs, (id) => queryResource(graph, id))
    case 'store':
      return resolveSingleArgQuery('store', qArgs, (id) => queryStore(graph, id))
    case 'context':
      return resolveSingleArgQuery('context', qArgs, (id) => queryContext(graph, id))
    case 'feature':
      return resolveSingleArgQuery('feature', qArgs, (id) => queryFeatureEdges(graph, id))
    case 'event':
      return resolveEventOrTraceQuery(graph, 'event', qArgs)
    case 'trace':
      return resolveEventOrTraceQuery(graph, 'trace', qArgs)
    case 'impact':
      return resolveSingleArgQuery('impact', qArgs, (key) => queryImpact(graph, key))
    case 'steps':
      return listStepCatalog()
    default:
      throw createPartCliError(
        PartCliErrorCode.usageInvalid,
        PartCliText.graphQueryUnknownSubcommand(what)
      )
  }
}
