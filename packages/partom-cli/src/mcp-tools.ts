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
  listStepCatalog,
  catalogParts,
  catalogUnits,
  checkProject,
  checkProjectIntegrations,
  createHostError,
  createUnit,
  DEFAULT_PLATFORM_INTEGRATIONS,
  deriveProjectPackageJson,
  EDIT_COMMANDS,
  editOptionsFor,
  executeEditCommand,
  findInProject,
  findIntegrationReferrers,
  generatePageJsonSchema,
  generateProjectTypes,
  HostErrorCode,
  hostErrorText,
  literal,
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
import {
  BRIEF_LIST_LIMIT,
  BRIEF_PAGE_LIMIT,
  briefAnswer,
  briefDryRun,
  briefImpact,
  briefOverview,
  briefPage,
  briefTrace
} from './mcp-brief.ts'
import { DevServerAgentChannel, type IAgentChannel } from './agent-report.ts'
import { PartCliErrorCode } from './error-code.ts'
import { createPartCliError, PartCliText } from './errors.ts'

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

/**
 * Tools that need a channel to the editing people: a local dev server, or a channel a hosted server
 * passes. They read presence, not the project, so they leave no agent activity.
 */
export const MCP_LOCAL_TOOLS: ReadonlySet<string> = new Set(['graph_focus', 'preview_problems'])

/** Answer size arguments every graph query takes. */
const SIZE_ARGS = {
  limit: { type: 'number', description: 'Entries kept per list (default 20).' },
  detail: {
    type: 'string',
    enum: ['brief', 'full'],
    description: 'brief (default) cuts long lists and counts them in `omitted`; full returns all.'
  }
} as const

/** Tools whose answer takes `SIZE_ARGS`. */
const SIZED_TOOLS: ReadonlySet<string> = new Set([
  'graph_overview',
  'graph_node',
  'graph_part',
  'graph_store',
  'graph_resource',
  'graph_context',
  'graph_event',
  'graph_trace',
  'graph_impact',
  'graph_focus'
])

/** Tool `def` with the answer size arguments when it takes them. */
function withSizeArgs(def: IMcpToolDef): IMcpToolDef {
  if (!SIZED_TOOLS.has(def.name)) return def
  return {
    ...def,
    inputSchema: {
      ...def.inputSchema,
      properties: { ...(def.inputSchema.properties as object), ...SIZE_ARGS }
    }
  }
}

/** Tools before the answer size arguments are added. */
const BASE_TOOL_DEFS: readonly IMcpToolDef[] = [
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
    name: 'catalog_steps',
    description:
      'List every event-chain step type with its localized title, description and typed arguments (the editor step palette reads the same catalog).',
    inputSchema: { type: 'object', properties: {} }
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
    name: 'catalog_integrations',
    description: 'List platform-approved third-party integrations with exact versions and status.',
    inputSchema: {
      type: 'object',
      properties: {
        category: { type: 'string' },
        status: { type: 'string', enum: ['approved', 'deprecated', 'blocked'] }
      }
    }
  },
  {
    name: 'project_integrations',
    description:
      'Inspect enabled project integrations, derived package.json closure, usage referrers, and integration findings.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'edit_integration',
    description:
      'Enable, disable, or configure a platform integration in part.config.ts (supports dryRun; refuses disable while referenced).',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['enable', 'disable', 'configure'] },
        integration: { type: 'string' },
        options: { type: 'object' },
        dryRun: { type: 'boolean' }
      },
      required: ['action', 'integration']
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
    description: 'Inspect one page node by canonical address (`node:<page>/<id>`).',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_part',
    description:
      'Locate a part definition, instances, and cell usages by canonical address (`part:<id>`).',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_store',
    description: 'List readers and writers for a store by canonical address (`store:<id>`).',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_resource',
    description: 'List callers and readers for a resource by canonical address (`resource:<id>`).',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_context',
    description:
      'List providers, fields, and consumers for a context by canonical address (`context:<id>`).',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_event',
    description:
      'Inspect effects and store writes wired to a node event by canonical address (`node:<page>/<id>#on.<event>`).',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_trace',
    description:
      'Trace causal impact from a node event (`node:<page>/<id>#on.<event>`) through effects, stores, derives, and nodes.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_impact',
    description: 'Compute reverse-BFS blast radius with grouped edges for any canonical `address`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } },
      required: ['address']
    }
  },
  {
    name: 'graph_focus',
    description:
      'Read the user-selected "point agent here" focus target from the running dev server, enriched with impact, and the page and nodes the person has open (`viewing`).',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'preview_problems',
    description:
      'Read the problems the running preview reported (uncaught errors, rejections, failed event chains such as a failed request, runtime and render errors), newest last. Pass the returned `cursor` as `after` to read only new ones.',
    inputSchema: { type: 'object', properties: { after: { type: 'number' } } }
  },
  {
    name: 'project_check',
    description:
      'Run contract & graph checks (optionally scoped to a canonical `address`), returning machine-actionable findings with code, loc, and fix.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' } }
    }
  },
  {
    name: 'edit_node',
    description:
      'Execute a deterministic page-node edit command targeting `address` (`node:<page>/<id>` or `page:<id>`) with optional `dryRun` returning diff + check result.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        command: {
          type: 'string',
          enum: Object.keys(EDIT_COMMANDS).filter((c) => c !== 'set-unit-config')
        },
        payload: { type: 'object' },
        dryRun: { type: 'boolean' }
      },
      required: ['address', 'command']
    }
  },
  {
    name: 'edit_unit_config',
    description:
      'Rewrite the literal config of any unit by canonical `address` (`<kind>:<id>`), with optional `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        config: { type: 'object' },
        merge: { type: 'boolean' },
        dryRun: { type: 'boolean' }
      },
      required: ['address', 'config']
    }
  },
  {
    name: 'create_unit',
    description:
      'Create a new unit file at canonical `address` (`<kind>:<id>`) with typed material stubs from its contract, or a new page at `page:<id>` (config `{ route, title }`; the route defaults to `/<id>`, the root is an empty column stack), supporting `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        config: { type: 'object' },
        dryRun: { type: 'boolean' }
      },
      required: ['address']
    }
  },
  {
    name: 'remove_unit',
    description:
      'Remove an unreferenced unit or page by canonical `address` (refuses with `UNIT_REFERENCED` + referrers if referenced; the last page is never removed), supporting `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: { address: { type: 'string' }, dryRun: { type: 'boolean' } },
      required: ['address']
    }
  },
  {
    name: 'rename',
    description:
      'Atomically rename a unit `address` to `to` (`<kind>:<id>` -> `<kind>:<new-id>`) and update every reference across pages and units, supporting `dryRun`.',
    inputSchema: {
      type: 'object',
      properties: {
        address: { type: 'string' },
        to: { type: 'string' },
        dryRun: { type: 'boolean' }
      },
      required: ['address', 'to']
    }
  }
]

/** Canonical list of MCP tools exposed by `partom mcp`. */
export const MCP_TOOL_DEFS: readonly IMcpToolDef[] = BASE_TOOL_DEFS.map(withSizeArgs)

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
  const direct = strArg(rawArgs, 'address')
  if (direct.length > 0) addrs.push(direct)
  const to = strArg(rawArgs, 'to')
  if (to.length > 0) addrs.push(to)
  if (name === 'edit_node') {
    const resObj = result as
      | { readonly page?: string; readonly affectedIds?: readonly string[] }
      | undefined
    const p = resObj?.page ?? ''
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
 * Executes one named MCP tool against `projectRoot` and reports its activity to `channel`
 * (fire-and-forget); `graph_focus` reads the channel. The default channel is the dev server the
 * project names. A server apart from any dev server passes its own channel, or `null` for none: the
 * project files then decide no outgoing request.
 */
export async function executeMcpTool(
  projectRoot: string,
  name: string,
  rawArgs: Readonly<Record<string, unknown>> = {},
  channel: IAgentChannel | null = new DevServerAgentChannel(projectRoot)
): Promise<unknown> {
  const out = await runMcpToolCore(projectRoot, name, rawArgs, channel)
  if (channel !== null && !MCP_LOCAL_TOOLS.has(name) && rawArgs.dryRun !== true) {
    const extracted = extractActivityAddresses(name, rawArgs, out)
    channel.report({
      type: activityKindOfTool(name),
      tool: name,
      addresses: extracted.addresses,
      ...(extracted.edited === undefined ? {} : { edited: extracted.edited }),
      ts: Date.now()
    })
  }
  return rawArgs.detail === 'full' ? out : briefToolAnswer(name, out, rawArgs)
}

/** Brief form of answer `out` of tool `name`; tools that answer small already return it as is. */
function briefToolAnswer(
  name: string,
  out: unknown,
  rawArgs: Readonly<Record<string, unknown>>
): unknown {
  if (out === null || typeof out !== 'object') return out
  const answer = out as Readonly<Record<string, unknown>>
  const limit = numArg(rawArgs, 'limit') ?? BRIEF_LIST_LIMIT
  if (rawArgs.dryRun === true && Array.isArray(answer.diffs)) return briefDryRun(answer)
  if (name === 'graph_find' || name === 'catalog_parts' || name === 'catalog_units')
    return briefPage(answer)
  if (name === 'graph_overview') return briefOverview(answer)
  if (name === 'graph_trace') return briefTrace(answer, limit)
  if (name === 'graph_impact') return briefImpact(answer, limit)
  // The asked part keeps its typed props; its users are cut.
  if (name === 'graph_part')
    return { ...(briefAnswer({ ...answer, part: null }, limit) as object), part: answer.part }
  return SIZED_TOOLS.has(name) ? briefAnswer(answer, limit) : answer
}

/** Core MCP tool dispatcher invoked by `executeMcpTool`; `graph_focus` reads `channel`. */
async function runMcpToolCore(
  projectRoot: string,
  name: string,
  rawArgs: Readonly<Record<string, unknown>>,
  channel: IAgentChannel | null
): Promise<unknown> {
  const dryRun = rawArgs.dryRun === true

  if (name === 'edit_node') {
    const addr = strArg(rawArgs, 'address')
    const parsed = parseAddress(addr)
    const command = strArg(rawArgs, 'command')
    const basePayload =
      rawArgs.payload !== null &&
      typeof rawArgs.payload === 'object' &&
      !Array.isArray(rawArgs.payload)
        ? (rawArgs.payload as Record<string, unknown>)
        : {}
    const payload: Record<string, unknown> = {
      ...basePayload,
      ...(parsed.kind === 'page' ? { page: parsed.id } : {}),
      ...(parsed.pageId !== undefined ? { page: parsed.pageId } : {}),
      ...(parsed.nodeId !== undefined ? { nodeId: parsed.nodeId } : {})
    }
    /** Scanned project when the edit fills a slot. */
    const editOptions = await editOptionsFor(projectRoot, command, payload)
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => executeEditCommand(tmp, command, payload, editOptions))
      : executeEditCommand(projectRoot, command, payload, editOptions)
  }

  if (name === 'edit_unit_config') {
    const parsed = parseAddress(strArg(rawArgs, 'address'))
    const payload: Record<string, unknown> = {
      config: rawArgs.config,
      merge: rawArgs.merge,
      kind: parsed.kind,
      id: parsed.id
    }
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => executeEditCommand(tmp, 'set-unit-config', payload))
      : executeEditCommand(projectRoot, 'set-unit-config', payload)
  }

  if (name === 'create_unit') {
    const parsed = parseAddress(strArg(rawArgs, 'address'))
    const input = {
      kind: parsed.kind,
      id: parsed.id,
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
    const from = strArg(rawArgs, 'address')
    const to = strArg(rawArgs, 'to')
    return dryRun
      ? runDryRunEdit(projectRoot, (tmp) => renameAddress(tmp, from, to))
      : renameAddress(projectRoot, from, to)
  }

  if (name === 'catalog_steps') return listStepCatalog()

  const project = await scanProject(projectRoot)
  const graph = buildGraph(project)

  if (name === 'graph_overview') return queryOverview(graph)
  if (name === 'graph_find') {
    return findInProject(project, {
      query: strArg(rawArgs, 'query'),
      kind: strArg(rawArgs, 'kind') || undefined,
      limit: numArg(rawArgs, 'limit') ?? BRIEF_PAGE_LIMIT,
      cursor: strArg(rawArgs, 'cursor') || undefined
    })
  }
  if (name === 'catalog_parts') {
    const origin = strArg(rawArgs, 'origin') as 'project' | 'library' | 'plugin' | ''
    return catalogParts(project, {
      origin: origin || undefined,
      limit: numArg(rawArgs, 'limit') ?? BRIEF_PAGE_LIMIT,
      cursor: strArg(rawArgs, 'cursor') || undefined
    })
  }
  if (name === 'catalog_units') {
    const origin = strArg(rawArgs, 'origin') as 'project' | 'library' | 'plugin' | ''
    return catalogUnits(project, {
      kind: strArg(rawArgs, 'kind') || undefined,
      origin: origin || undefined,
      limit: numArg(rawArgs, 'limit') ?? BRIEF_PAGE_LIMIT,
      cursor: strArg(rawArgs, 'cursor') || undefined
    })
  }
  if (name === 'contract_get') {
    return buildUnitContractSchema(project, graph, strArg(rawArgs, 'address'))
  }
  if (name === 'graph_node') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    return queryNode(graph, resolved.parsed.pageId ?? '', resolved.parsed.nodeId ?? '')
  }
  if (name === 'graph_part') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    return queryPart(graph, resolved.parsed.id)
  }
  if (name === 'graph_store') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    return queryStore(graph, resolved.parsed.id)
  }
  if (name === 'graph_resource') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    return queryResource(graph, resolved.parsed.id)
  }
  if (name === 'graph_context') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    return queryContext(graph, resolved.parsed.id)
  }
  if (name === 'graph_event' || name === 'graph_trace') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    const pageId = resolved.parsed.pageId ?? ''
    const nodeId = resolved.parsed.nodeId ?? ''
    const ev = resolved.parsed.fragment?.startsWith('on.') ? resolved.parsed.fragment.slice(3) : ''
    return name === 'graph_event'
      ? queryEvent(graph, pageId, nodeId, ev)
      : queryTrace(graph, pageId, nodeId, ev)
  }
  if (name === 'graph_impact') {
    const resolved = resolveAddressOrThrow(project, graph, strArg(rawArgs, 'address'))
    // An entry the graph has no item for, such as one message key, counts as its unit.
    const impact =
      queryImpact(graph, resolved.canonical) ?? queryImpact(graph, resolved.canonical.split('#')[0])
    if (impact === undefined) return undefined
    return { ...impact, groupedDirect: groupImpactEdges(impact.direct) }
  }
  if (name === 'graph_focus') {
    if (channel === null)
      throw createPartCliError(
        PartCliErrorCode.mcpToolLocalOnly,
        PartCliText.mcpToolLocalOnly(name)
      )
    const focusRes = await channel.focus()
    /** Page and nodes the person views, when the editor reported them. */
    const viewing = focusRes.viewing ?? null
    if (focusRes.focus === null) return { focus: null, trail: focusRes.trail, viewing }
    const impacts: Record<string, unknown> = {}
    for (const addr of focusRes.focus.addresses) {
      const imp = queryImpact(graph, addr)
      if (imp !== undefined) {
        impacts[addr] = briefImpact(
          { ...imp, groupedDirect: groupImpactEdges(imp.direct) },
          BRIEF_LIST_LIMIT
        )
      }
    }
    return { focus: focusRes.focus, impacts, trail: focusRes.trail, viewing }
  }
  if (name === 'preview_problems') {
    if (channel === null)
      throw createPartCliError(
        PartCliErrorCode.mcpToolLocalOnly,
        PartCliText.mcpToolLocalOnly(name)
      )
    return channel.problems(typeof rawArgs.after === 'number' ? rawArgs.after : 0)
  }
  if (name === 'catalog_integrations') {
    const category = strArg(rawArgs, 'category') || undefined
    const status = strArg(rawArgs, 'status') || undefined
    const items = DEFAULT_PLATFORM_INTEGRATIONS.filter(
      (i) =>
        (category === undefined || i.category === category) &&
        (status === undefined || i.status === status)
    )
    return { items, total: items.length }
  }
  if (name === 'project_integrations') {
    const derived = deriveProjectPackageJson(project)
    const findings = checkProjectIntegrations(project)
    const items = DEFAULT_PLATFORM_INTEGRATIONS.map((entry) => ({
      ...entry,
      enabled: derived.enabledIntegrations.includes(entry.id),
      referrers: findIntegrationReferrers(project, entry.id)
    }))
    return { derivedPackageJson: derived, items, findings }
  }
  if (name === 'edit_integration') {
    const action = strArg(rawArgs, 'action')
    const integrationId = strArg(rawArgs, 'integration')
    const dryRun = rawArgs.dryRun === true
    const entry = DEFAULT_PLATFORM_INTEGRATIONS.find((i) => i.id === integrationId)
    if (entry === undefined) {
      throw createHostError(
        HostErrorCode.UNIT_NOT_FOUND,
        hostErrorText.unitNotFound('integration', integrationId)
      )
    }
    const pluginName = entry.adapterPlugin ?? entry.id
    const currentPlugins = [...(project.config.plugins ?? [])]
    if (action === 'disable') {
      const referrers = findIntegrationReferrers(project, integrationId)
      if (referrers.length > 0) {
        throw createHostError(
          HostErrorCode.UNIT_REFERENCED,
          hostErrorText.unitReferenced(`integration:${integrationId}`, referrers)
        )
      }
    }
    const nextPlugins =
      action === 'enable'
        ? currentPlugins.includes(pluginName)
          ? currentPlugins
          : [...currentPlugins, pluginName]
        : action === 'disable'
          ? currentPlugins.filter((p) => p !== pluginName)
          : currentPlugins
    const nextPluginOptions = {
      ...project.config.pluginOptions,
      ...(action === 'configure' && rawArgs.options !== null && typeof rawArgs.options === 'object'
        ? { [pluginName]: rawArgs.options as Readonly<Record<string, unknown>> }
        : {})
    }
    const nextConfig = {
      ...project.config,
      plugins: nextPlugins,
      ...(Object.keys(nextPluginOptions).length > 0 ? { pluginOptions: nextPluginOptions } : {})
    }
    const nextText = `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig(${literal(nextConfig)})\n`
    if (!dryRun) {
      const { writeFileSync } = await import('node:fs')
      writeFileSync(join(projectRoot, 'part.config.ts'), nextText, 'utf8')
    }
    const updatedProject = dryRun
      ? { ...project, config: nextConfig }
      : await scanProject(projectRoot)
    return {
      ok: true,
      dryRun,
      action,
      integration: integrationId,
      derivedPackageJson: deriveProjectPackageJson(updatedProject)
    }
  }
  if (name === 'project_check') {
    const scope = strArg(rawArgs, 'address') || undefined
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
