/**
 * MCP tool definitions, address-aligned executor, resources, and prompts (`@migaia/partom-cli`):
 * Implements canonical address grammar, `UNKNOWN_ADDRESS` suggestions, `graph_find`,
 * `catalog_parts`, `catalog_units`, `contract_get`, `create_unit`, `remove_unit`, `rename`,
 * `dryRun` diff+check previews, scoped `project_check`, and `partom://` MCP resources.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  buildGraph,
  buildUnitContractSchema,
  catalogParts,
  catalogUnits,
  checkProject,
  createHostError,
  createUnit,
  EDIT_COMMANDS,
  executeEditCommand,
  findInProject,
  generatePageJsonSchema,
  generateProjectTypes,
  HostErrorCode,
  hostErrorText,
  parseAddress,
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryResource,
  queryStore,
  queryTrace,
  removeUnit,
  renameAddress,
  resolveAddressOrThrow,
  runDryRunEdit,
  scanProject,
  unitKey
} from '@migaia/part-host'
import { fetchDevServerFocus, reportMcpActivity } from './agent-report.ts'

/** Declarative MCP tool specification returned by `tools/list`. */
export type IMcpToolDef = {
  readonly name: string
  readonly description: string
  readonly inputSchema: Readonly<Record<string, unknown>>
}

/** Declarative MCP prompt specification returned by `prompts/list`. */
export type IMcpPromptDef = {
  readonly name: string
  readonly description: string
  readonly arguments?: readonly {
    readonly name: string
    readonly description: string
    readonly required?: boolean
  }[]
}

/** Canonical list of MCP tools exposed by `partom mcp`. */
export const MCP_TOOL_DEFS: readonly IMcpToolDef[] = [
  {
    name: 'graph_overview',
    description: 'Return compact point/line/surface overview of the project relationship graph.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'graph_find',
    description:
      'Search units, pages, nodes, columns, error codes, and messages by text/kind; returns canonical addresses and exact loc.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        kind: { type: 'string' },
        limit: { type: 'number' },
        cursor: { type: 'string' }
      }
    }
  },
  {
    name: 'catalog_parts',
    description:
      'List available parts (project, library, plugin) with typed props, event payloads, slots, and exact loc (paginated).',
    inputSchema: {
      type: 'object',
      properties: {
        origin: { type: 'string', enum: ['project', 'library', 'plugin'] },
        limit: { type: 'number' },
        cursor: { type: 'string' }
      }
    }
  },
  {
    name: 'catalog_units',
    description: 'List project units with kind/origin filtering and cursor pagination.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        origin: { type: 'string', enum: ['project', 'library', 'plugin'] },
        limit: { type: 'number' },
        cursor: { type: 'string' }
      }
    }
  },
  {
    name: 'contract_get',
    description: 'Return the JSON Schema contract (config + declared I/O) for any unit address.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_node',
    description:
      'Inspect one page node by canonical address (`node:<page>/<id>`) or `{ page, node }`.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        page: { type: 'string' },
        node: { type: 'string' }
      }
    }
  },
  {
    name: 'graph_part',
    description:
      'Locate a part definition, instances, and cell usages by address (`part:<id>`) or `part`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, part: { type: 'string' } }
    }
  },
  {
    name: 'graph_store',
    description: 'List readers and writers for a store by address (`store:<id>`) or `store`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, store: { type: 'string' } }
    }
  },
  {
    name: 'graph_resource',
    description:
      'List callers and readers for a resource by address (`resource:<id>`) or `resource`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, resource: { type: 'string' } }
    }
  },
  {
    name: 'graph_context',
    description:
      'List providers, fields, and consumers for a context by address (`context:<id>`) or `context`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, context: { type: 'string' } }
    }
  },
  {
    name: 'graph_event',
    description:
      'Inspect effects and store writes wired to a node event (`node:<page>/<id>#on.<ev>`).',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        page: { type: 'string' },
        node: { type: 'string' },
        event: { type: 'string' }
      }
    }
  },
  {
    name: 'graph_trace',
    description:
      'Trace causal impact from a node event through effects, stores, derives, and nodes.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        page: { type: 'string' },
        node: { type: 'string' },
        event: { type: 'string' }
      }
    }
  },
  {
    name: 'graph_impact',
    description: 'Compute reverse-BFS blast radius with grouped edges for any canonical address.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, target: { type: 'string' } }
    }
  },
  {
    name: 'graph_focus',
    description:
      'Read the user-selected "point agent here" focus target from the running dev server, enriched with impact.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'project_check',
    description:
      'Run contract & graph checks (optionally scoped to a canonical `address`), returning machine-actionable findings with code, loc, and fix.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, scope: { type: 'string' } }
    }
  },
  {
    name: 'edit_node',
    description:
      'Execute a deterministic page-node edit command with optional `dryRun` returning diff + check result.',
    inputSchema: {
      type: 'object',
      properties: {
        command: {
          type: 'string',
          enum: Object.keys(EDIT_COMMANDS).filter((c) => c !== 'set-unit-config')
        },
        payload: { type: 'object' },
        dryRun: { type: 'boolean' }
      },
      required: ['command']
    }
  },
  {
    name: 'edit_unit_config',
    description:
      'Rewrite the literal config of any unit (accepts `address` or `kind`+`id`), with optional `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        kind: { type: 'string' },
        id: { type: 'string' },
        config: { type: 'object' },
        merge: { type: 'boolean' },
        dryRun: { type: 'boolean' }
      },
      required: ['config']
    }
  },
  {
    name: 'create_unit',
    description:
      'Create a new unit file with typed material stubs from its contract, supporting `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        id: { type: 'string' },
        config: { type: 'object' },
        dryRun: { type: 'boolean' }
      },
      required: ['kind', 'id']
    }
  },
  {
    name: 'remove_unit',
    description:
      'Remove an unreferenced unit by canonical `address` (refuses with `UNIT_REFERENCED` + referrers if referenced), supporting `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, dryRun: { type: 'boolean' } },
      required: ['address']
    }
  },
  {
    name: 'rename',
    description:
      'Atomically rename a unit address (`from` -> `to`) and update every reference across pages and units, supporting `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string' },
        to: { type: 'string' },
        dryRun: { type: 'boolean' }
      },
      required: ['from', 'to']
    }
  }
]

/** Built-in MCP workflow prompts guiding progressive disclosure. */
export const MCP_PROMPTS: readonly IMcpPromptDef[] = [
  {
    name: 'locate-and-edit',
    description:
      'Locate a target via graph_find, inspect its contract, dry-run the edit, and verify.',
    arguments: [{ name: 'goal', description: 'What you want to find or change', required: true }]
  }
]

/** Reads a string parameter from `args` (empty string fallback when absent). */
function strArg(args: Readonly<Record<string, unknown>>, key: string): string {
  const value = args[key]
  return typeof value === 'string' ? value : ''
}

/** Reads an optional positive number parameter from `args`. */
function numArg(args: Readonly<Record<string, unknown>>, key: string): number | undefined {
  const value = args[key]
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined
}

/** Groups an impact's direct edges per referencing unit key for compact progressive disclosure. */
function groupImpactEdges(
  direct: readonly {
    readonly unit: { readonly key: string }
    readonly edge: string
    readonly label?: string
  }[]
) {
  const byUnit = new Map<string, { readonly unit: unknown; readonly edges: string[] }>()
  for (const item of direct) {
    const existing = byUnit.get(item.unit.key)
    const tag = item.label ? `${item.edge}(${item.label})` : item.edge
    if (existing !== undefined) existing.edges.push(tag)
    else byUnit.set(item.unit.key, { unit: item.unit, edges: [tag] })
  }
  return [...byUnit.values()]
}

/** Resolves a canonical address from either explicit `address` or legacy shorthand fields. */
function buildAddressFromArgs(
  rawArgs: Readonly<Record<string, unknown>>,
  defaultKind: string,
  legacyKey: string
): string {
  const explicit = strArg(rawArgs, 'address')
  if (explicit.length > 0) return explicit
  const val = strArg(rawArgs, legacyKey)
  return val.includes(':') ? val : `${defaultKind}:${val}`
}

/** Classifies an MCP tool name into an agent-map activity kind. */
function activityKindOfTool(name: string): 'read' | 'edit' | 'check' | 'impact' {
  if (
    name === 'edit_node' ||
    name === 'edit_unit_config' ||
    name === 'create_unit' ||
    name === 'remove_unit' ||
    name === 'rename'
  ) {
    return 'edit'
  }
  if (name === 'project_check') return 'check'
  if (name === 'graph_impact' || name === 'graph_trace') return 'impact'
  return 'read'
}

/** Extracts touched canonical addresses from an MCP tool invocation for agent-map trail reporting. */
function extractActivityAddresses(
  name: string,
  rawArgs: Readonly<Record<string, unknown>>,
  result: unknown
): { readonly addresses: readonly string[]; readonly edited?: readonly string[] } {
  const addrs: string[] = []
  const direct = strArg(rawArgs, 'address') || strArg(rawArgs, 'target') || strArg(rawArgs, 'from')
  if (direct.length > 0) addrs.push(direct)
  const to = strArg(rawArgs, 'to')
  if (to.length > 0) addrs.push(to)
  const page = strArg(rawArgs, 'page')
  const node = strArg(rawArgs, 'node')
  if (page.length > 0 && node.length > 0) addrs.push(`node:${page}/${node}`)
  if (name === 'edit_node') {
    const resObj = result as
      | { readonly page?: string; readonly affectedIds?: readonly string[] }
      | undefined
    const p =
      resObj?.page ?? strArg((rawArgs.payload as Record<string, unknown>) ?? rawArgs, 'page')
    const edited = (resObj?.affectedIds ?? []).map((id) => (p ? `node:${p}/${id}` : id))
    return { addresses: edited.length > 0 ? edited : addrs, edited }
  }
  if (name === 'create_unit' || name === 'remove_unit' || name === 'edit_unit_config') {
    const resObj = result as
      | { readonly address?: string; readonly kind?: string; readonly id?: string }
      | undefined
    const a =
      resObj?.address ?? (resObj?.kind && resObj?.id ? `${resObj.kind}:${resObj.id}` : undefined)
    if (a !== undefined && !addrs.includes(a)) addrs.push(a)
    return { addresses: addrs, edited: addrs }
  }
  return { addresses: addrs }
}

/**
 * Executes one named MCP tool against `projectRoot` and reports activity fire-and-forget when a dev
 * server is active.
 */
export async function executeMcpTool(
  projectRoot: string,
  name: string,
  rawArgs: Readonly<Record<string, unknown>> = {}
): Promise<unknown> {
  const out = await runMcpToolCore(projectRoot, name, rawArgs)
  if (name !== 'graph_focus' && rawArgs.dryRun !== true) {
    const extracted = extractActivityAddresses(name, rawArgs, out)
    reportMcpActivity(projectRoot, {
      type: activityKindOfTool(name),
      tool: name,
      addresses: extracted.addresses,
      ...(extracted.edited === undefined ? {} : { edited: extracted.edited }),
      ts: Date.now()
    })
  }
  return out
}

/** Core MCP tool dispatcher invoked by `executeMcpTool`. */
async function runMcpToolCore(
  projectRoot: string,
  name: string,
  rawArgs: Readonly<Record<string, unknown>>
): Promise<unknown> {
  const dryRun = rawArgs.dryRun === true

  if (name === 'edit_node') {
    const command = strArg(rawArgs, 'command')
    const payload =
      rawArgs.payload !== null &&
      typeof rawArgs.payload === 'object' &&
      !Array.isArray(rawArgs.payload)
        ? (rawArgs.payload as Record<string, unknown>)
        : rawArgs
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => executeEditCommand(tmp, command, payload))
      : executeEditCommand(projectRoot, command, payload)
  }

  if (name === 'edit_unit_config') {
    let payload: Record<string, unknown> = { ...rawArgs }
    const addr = strArg(rawArgs, 'address')
    if (addr.length > 0) {
      const parsed = parseAddress(addr)
      payload = { ...payload, kind: parsed.kind, id: parsed.id }
    }
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => executeEditCommand(tmp, 'set-unit-config', payload))
      : executeEditCommand(projectRoot, 'set-unit-config', payload)
  }

  if (name === 'create_unit') {
    const input = {
      kind: strArg(rawArgs, 'kind'),
      id: strArg(rawArgs, 'id'),
      config:
        rawArgs.config !== null &&
        typeof rawArgs.config === 'object' &&
        !Array.isArray(rawArgs.config)
          ? (rawArgs.config as Record<string, unknown>)
          : {}
    }
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => createUnit(tmp, input))
      : createUnit(projectRoot, input)
  }

  if (name === 'remove_unit') {
    const address = strArg(rawArgs, 'address')
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => removeUnit(tmp, address))
      : removeUnit(projectRoot, address)
  }

  if (name === 'rename') {
    const from = strArg(rawArgs, 'from')
    const to = strArg(rawArgs, 'to')
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => renameAddress(tmp, from, to))
      : renameAddress(projectRoot, from, to)
  }

  const project = await scanProject(projectRoot)
  const graph = buildGraph(project)

  if (name === 'graph_overview') return queryOverview(graph)
  if (name === 'graph_find') {
    return findInProject(project, {
      query: strArg(rawArgs, 'query'),
      kind: strArg(rawArgs, 'kind') || undefined,
      limit: numArg(rawArgs, 'limit'),
      cursor: strArg(rawArgs, 'cursor') || undefined
    })
  }
  if (name === 'catalog_parts') {
    const origin = strArg(rawArgs, 'origin') as 'project' | 'library' | 'plugin' | ''
    return catalogParts(project, {
      origin: origin || undefined,
      limit: numArg(rawArgs, 'limit'),
      cursor: strArg(rawArgs, 'cursor') || undefined
    })
  }
  if (name === 'catalog_units') {
    const origin = strArg(rawArgs, 'origin') as 'project' | 'library' | 'plugin' | ''
    return catalogUnits(project, {
      kind: strArg(rawArgs, 'kind') || undefined,
      origin: origin || undefined,
      limit: numArg(rawArgs, 'limit'),
      cursor: strArg(rawArgs, 'cursor') || undefined
    })
  }
  if (name === 'contract_get') {
    return buildUnitContractSchema(project, graph, strArg(rawArgs, 'address'))
  }
  if (name === 'graph_node') {
    const addr =
      strArg(rawArgs, 'address') || `node:${strArg(rawArgs, 'page')}/${strArg(rawArgs, 'node')}`
    const resolved = resolveAddressOrThrow(project, graph, addr)
    return queryNode(graph, resolved.parsed.pageId ?? '', resolved.parsed.nodeId ?? '')
  }
  if (name === 'graph_part') {
    const addr = buildAddressFromArgs(rawArgs, 'part', 'part')
    const resolved = resolveAddressOrThrow(project, graph, addr)
    return queryPart(graph, resolved.parsed.id)
  }
  if (name === 'graph_store') {
    const addr = buildAddressFromArgs(rawArgs, 'store', 'store')
    const resolved = resolveAddressOrThrow(project, graph, addr)
    return queryStore(graph, resolved.parsed.id)
  }
  if (name === 'graph_resource') {
    const addr = buildAddressFromArgs(rawArgs, 'resource', 'resource')
    const resolved = resolveAddressOrThrow(project, graph, addr)
    return queryResource(graph, resolved.parsed.id)
  }
  if (name === 'graph_context') {
    const addr = buildAddressFromArgs(rawArgs, 'context', 'context')
    const resolved = resolveAddressOrThrow(project, graph, addr)
    return queryContext(graph, resolved.parsed.id)
  }
  if (name === 'graph_event' || name === 'graph_trace') {
    const addr = strArg(rawArgs, 'address')
    let pageId = strArg(rawArgs, 'page')
    let nodeId = strArg(rawArgs, 'node')
    let ev = strArg(rawArgs, 'event')
    if (addr.length > 0) {
      const resolved = resolveAddressOrThrow(project, graph, addr)
      pageId = resolved.parsed.pageId ?? pageId
      nodeId = resolved.parsed.nodeId ?? nodeId
      if (resolved.parsed.fragment?.startsWith('on.')) ev = resolved.parsed.fragment.slice(3)
    } else {
      resolveAddressOrThrow(project, graph, `node:${pageId}/${nodeId}`)
    }
    return name === 'graph_event'
      ? queryEvent(graph, pageId, nodeId, ev)
      : queryTrace(graph, pageId, nodeId, ev)
  }
  if (name === 'graph_impact') {
    const addr = strArg(rawArgs, 'address') || strArg(rawArgs, 'target')
    const resolved = resolveAddressOrThrow(project, graph, addr)
    const impact = queryImpact(graph, resolved.canonical)
    if (impact === undefined) return undefined
    return { ...impact, groupedDirect: groupImpactEdges(impact.direct) }
  }
  if (name === 'graph_focus') {
    const focusRes = await fetchDevServerFocus(projectRoot)
    if (focusRes.focus === null) return { focus: null, trail: focusRes.trail }
    const impacts: Record<string, unknown> = {}
    for (const addr of focusRes.focus.addresses) {
      const imp = queryImpact(graph, addr)
      if (imp !== undefined) {
        impacts[addr] = { ...imp, groupedDirect: groupImpactEdges(imp.direct) }
      }
    }
    return { focus: focusRes.focus, impacts, trail: focusRes.trail }
  }
  if (name === 'project_check') {
    const scope = strArg(rawArgs, 'address') || strArg(rawArgs, 'scope') || undefined
    if (scope !== undefined) resolveAddressOrThrow(project, graph, scope)
    const findings = checkProject(project, scope === undefined ? undefined : { scope })
    return {
      ok: graph.problems.length === 0 && findings.every((f) => f.level !== 'error'),
      ...(scope === undefined ? {} : { scope }),
      problems: graph.problems,
      findings
    }
  }
  throw createHostError(HostErrorCode.MCP_INVALID_TOOL, hostErrorText.mcpInvalidTool(name))
}

/** Lists MCP resources (`partom://types`, `partom://page-schema`, and per-unit/page resources). */
export async function listMcpResources(projectRoot: string) {
  const project = await scanProject(projectRoot)
  const resources: { readonly uri: string; readonly name: string; readonly mimeType: string }[] = [
    { uri: 'partom://types', name: 'Generated project types (.d.ts)', mimeType: 'text/typescript' },
    {
      uri: 'partom://page-schema',
      name: 'Generated page JSON Schema',
      mimeType: 'application/schema+json'
    }
  ]
  for (const page of project.pages) {
    resources.push({
      uri: `partom://source/page:${page.id}`,
      name: `Page JSON: ${page.id}`,
      mimeType: 'application/json'
    })
  }
  for (const unit of project.units.values()) {
    if (unit.origin !== 'project') continue
    const addr = unitKey(unit.kind, unit.id)
    resources.push(
      { uri: `partom://source/${addr}`, name: `Source: ${addr}`, mimeType: 'text/typescript' },
      {
        uri: `partom://contract/${addr}`,
        name: `Contract Schema: ${addr}`,
        mimeType: 'application/schema+json'
      }
    )
  }
  return resources
}

/**
 * Reads one MCP resource URI (`partom://types`, `partom://page-schema`, `partom://source/<addr>`,
 * `partom://contract/<addr>`).
 */
export async function readMcpResource(projectRoot: string, uri: string) {
  const project = await scanProject(projectRoot)
  if (uri === 'partom://types') {
    return { uri, mimeType: 'text/typescript', text: generateProjectTypes(project) }
  }
  if (uri === 'partom://page-schema') {
    return {
      uri,
      mimeType: 'application/schema+json',
      text: `${JSON.stringify(generatePageJsonSchema(project), null, 2)}\n`
    }
  }
  const graph = buildGraph(project)
  if (uri.startsWith('partom://contract/')) {
    const addr = uri.slice('partom://contract/'.length)
    const schema = buildUnitContractSchema(project, graph, addr)
    return {
      uri,
      mimeType: 'application/schema+json',
      text: `${JSON.stringify(schema, null, 2)}\n`
    }
  }
  if (uri.startsWith('partom://source/')) {
    const addr = uri.slice('partom://source/'.length)
    const resolved = resolveAddressOrThrow(project, graph, addr)
    if (resolved.parsed.kind === 'page') {
      const page = project.pages.find((p) => p.id === resolved.parsed.id)
      const text = page ? readFileSync(join(projectRoot, page.path), 'utf8') : ''
      return { uri, mimeType: 'application/json', text }
    }
    const unit = project.units.get(unitKey(resolved.parsed.kind, resolved.parsed.id))
    const text = unit ? readFileSync(unit.file, 'utf8') : ''
    return { uri, mimeType: 'text/typescript', text }
  }
  throw createHostError(HostErrorCode.UNKNOWN_ADDRESS, hostErrorText.unknownAddress(uri, []))
}
