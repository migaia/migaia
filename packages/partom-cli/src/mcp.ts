/**
 * Model Context Protocol (MCP) tool registry, executor, and stdio JSON-RPC server
 * (`framework/mcp.ts`, Wave 6 Editor R15): Exposes graph queries, `project_check`, and
 * deterministic `edit_node`/`edit_unit_config` tools.
 */
import { checkProject } from '@migaia/part-host'
import { EDIT_COMMANDS, executeEditCommand } from '@migaia/part-host'
import { createHostError, HostErrorCode } from '@migaia/part-host'
import {
  buildGraph,
  queryContext,
  queryEvent,
  queryImpact,
  queryNode,
  queryOverview,
  queryPart,
  queryResource,
  queryStore,
  queryTrace
} from '@migaia/part-host'
import { scanProject } from '@migaia/part-host'
import { hostErrorText } from '@migaia/part-host'

/** Declarative MCP tool specification returned by `tools/list`. */
export type IMcpToolDef = {
  readonly name: string
  readonly description: string
  readonly inputSchema: Readonly<Record<string, unknown>>
}

/** Incoming JSON-RPC 2.0 request envelope over stdio. */
export type IMcpJsonRpcRequest = {
  readonly jsonrpc?: string
  readonly id?: string | number | null
  readonly method: string
  readonly params?: Readonly<Record<string, unknown>>
}

/** Outgoing JSON-RPC 2.0 response envelope over stdio. */
export type IMcpJsonRpcResponse = {
  readonly jsonrpc: '2.0'
  readonly id: string | number | null
  readonly result?: unknown
  readonly error?: { readonly code: number; readonly message: string }
}

/** Canonical list of MCP tools exposed by `partom mcp`. */
export const MCP_TOOL_DEFS: readonly IMcpToolDef[] = [
  {
    name: 'graph_overview',
    description: 'Return point/line/surface overview of the project relationship graph.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'graph_node',
    description:
      'Inspect one page node (part source, bindings, indirect stores, hooks, cells, events).',
    inputSchema: {
      type: 'object',
      properties: { page: { type: 'string' }, node: { type: 'string' } },
      required: ['page', 'node']
    }
  },
  {
    name: 'graph_part',
    description: 'Locate a part definition, its page instances, and custom cell usages.',
    inputSchema: { type: 'object', properties: { part: { type: 'string' } }, required: ['part'] }
  },
  {
    name: 'graph_store',
    description: 'List direct/indirect readers and writers for a store unit.',
    inputSchema: { type: 'object', properties: { store: { type: 'string' } }, required: ['store'] }
  },
  {
    name: 'graph_resource',
    description: 'List effects calling a resource and page nodes reading it.',
    inputSchema: {
      type: 'object',
      properties: { resource: { type: 'string' } },
      required: ['resource']
    }
  },
  {
    name: 'graph_context',
    description: 'List providers, backing store fields, and consumers of a context unit.',
    inputSchema: {
      type: 'object',
      properties: { context: { type: 'string' } },
      required: ['context']
    }
  },
  {
    name: 'graph_event',
    description: 'Inspect effects and direct store writes attached to one node event.',
    inputSchema: {
      type: 'object',
      properties: { page: { type: 'string' }, node: { type: 'string' }, event: { type: 'string' } },
      required: ['page', 'node', 'event']
    }
  },
  {
    name: 'graph_trace',
    description:
      'Trace causal impact from a UI event through effects, stores, derives, and affected nodes.',
    inputSchema: {
      type: 'object',
      properties: { page: { type: 'string' }, node: { type: 'string' }, event: { type: 'string' } },
      required: ['page', 'node', 'event']
    }
  },
  {
    name: 'graph_impact',
    description:
      'Compute reverse-BFS blast radius for a graph target key (`store:x`, `part:y`, `effect:z`).',
    inputSchema: {
      type: 'object',
      properties: { target: { type: 'string' } },
      required: ['target']
    }
  },
  {
    name: 'project_check',
    description: 'Run graph and contract validation checks against the project.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'edit_node',
    description:
      'Execute a deterministic page-node edit command (`add-node`, `remove-node`, `move-node`, `copy-node`, `wrap-fragment`, `set-prop`, `set-layer`, `batch-nodes`).',
    inputSchema: {
      type: 'object',
      properties: {
        command: {
          type: 'string',
          enum: Object.keys(EDIT_COMMANDS).filter((c) => c !== 'set-unit-config')
        },
        payload: { type: 'object' }
      },
      required: ['command']
    }
  },
  {
    name: 'edit_unit_config',
    description:
      'Rewrite the plain literal config of any unit (`store`, `derive`, `resource`, `effect`, `errors`, `context`, `model`, `hook`, `layout`).',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string' },
        id: { type: 'string' },
        config: { type: 'object' },
        merge: { type: 'boolean' }
      },
      required: ['kind', 'id', 'config']
    }
  }
]

/** Reads a string parameter from `args` (empty string fallback when absent). */
function strArg(args: Readonly<Record<string, unknown>>, key: string): string {
  /** Candidate argument value. */
  const value = args[key]
  return typeof value === 'string' ? value : ''
}

/** Executes one named MCP tool against `projectRoot`. */
export async function executeMcpTool(
  projectRoot: string,
  name: string,
  rawArgs: Readonly<Record<string, unknown>> = {}
): Promise<unknown> {
  if (name === 'edit_node') {
    /** Node edit subcommand name. */
    const command = strArg(rawArgs, 'command')
    /** Nested `payload` object or flat sibling properties. */
    const payload =
      rawArgs.payload !== null &&
      typeof rawArgs.payload === 'object' &&
      !Array.isArray(rawArgs.payload)
        ? (rawArgs.payload as Record<string, unknown>)
        : rawArgs
    return executeEditCommand(projectRoot, command, payload)
  }
  if (name === 'edit_unit_config') {
    return executeEditCommand(projectRoot, 'set-unit-config', rawArgs)
  }

  /** Scanned project metadata and units. */
  const project = await scanProject(projectRoot)
  /** Relationship graph built from the scanned project. */
  const graph = buildGraph(project)

  if (name === 'graph_overview') return queryOverview(graph)
  if (name === 'graph_node')
    return queryNode(graph, strArg(rawArgs, 'page'), strArg(rawArgs, 'node'))
  if (name === 'graph_part') return queryPart(graph, strArg(rawArgs, 'part'))
  if (name === 'graph_store') return queryStore(graph, strArg(rawArgs, 'store'))
  if (name === 'graph_resource') return queryResource(graph, strArg(rawArgs, 'resource'))
  if (name === 'graph_context') return queryContext(graph, strArg(rawArgs, 'context'))
  if (name === 'graph_event') {
    return queryEvent(
      graph,
      strArg(rawArgs, 'page'),
      strArg(rawArgs, 'node'),
      strArg(rawArgs, 'event')
    )
  }
  if (name === 'graph_trace') {
    return queryTrace(
      graph,
      strArg(rawArgs, 'page'),
      strArg(rawArgs, 'node'),
      strArg(rawArgs, 'event')
    )
  }
  if (name === 'graph_impact') return queryImpact(graph, strArg(rawArgs, 'target'))
  if (name === 'project_check') {
    /** Contract checker findings. */
    const findings = checkProject(project)
    return {
      ok: graph.problems.length === 0 && findings.every((f) => f.level !== 'error'),
      problems: graph.problems,
      findings
    }
  }
  throw createHostError(HostErrorCode.MCP_INVALID_TOOL, hostErrorText.mcpInvalidTool(name))
}

/** Handles one JSON-RPC 2.0 MCP request and returns a response (or `undefined` for notifications). */
export async function handleMcpJsonRpcRequest(
  projectRoot: string,
  req: IMcpJsonRpcRequest
): Promise<IMcpJsonRpcResponse | undefined> {
  if (req.method === 'notifications/initialized') return undefined
  /** JSON-RPC request correlation id. */
  const id = req.id ?? null
  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {} },
        serverInfo: { name: 'partom-mcp', version: '0.1.0' }
      }
    }
  }
  if (req.method === 'ping') return { jsonrpc: '2.0', id, result: {} }
  if (req.method === 'tools/list') return { jsonrpc: '2.0', id, result: { tools: MCP_TOOL_DEFS } }
  if (req.method === 'tools/call') {
    /** Tool name from `params.name`. */
    const toolName = typeof req.params?.name === 'string' ? req.params.name : ''
    /** Tool arguments object from `params.arguments`. */
    const toolArgs =
      req.params?.arguments !== null &&
      typeof req.params?.arguments === 'object' &&
      !Array.isArray(req.params?.arguments)
        ? (req.params.arguments as Record<string, unknown>)
        : {}
    try {
      /** Executed tool result payload. */
      const data = await executeMcpTool(projectRoot, toolName, toolArgs)
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
      }
    } catch (error) {
      return {
        jsonrpc: '2.0',
        id,
        result: {
          isError: true,
          content: [{ type: 'text', text: error instanceof Error ? error.message : String(error) }]
        }
      }
    }
  }
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Method not found: ${req.method}` } }
}

/** Stateful stdio JSON-RPC line/header reader serving MCP requests for one project root. */
class McpStdioRunner {
  /** Target project root directory served by this MCP session. */
  readonly #projectRoot: string
  /** Accumulated undecoded UTF-8 input buffer. */
  #buffer = ''
  /** Sequential processing chain ensuring in-order JSON-RPC responses. */
  #pending: Promise<void> = Promise.resolve()

  /** Creates a stdio runner bound to `projectRoot`. */
  constructor(projectRoot: string) {
    this.#projectRoot = projectRoot
  }

  /** Appends an incoming stdin chunk and extracts complete JSON-RPC messages. */
  pushChunk(chunk: string): void {
    this.#buffer += chunk
    this.#drain()
  }

  /** Extracts newline-delimited JSON lines from `#buffer` and schedules handling. */
  #drain(): void {
    while (true) {
      /** Position of the next newline delimiter. */
      const nl = this.#buffer.indexOf('\n')
      if (nl < 0) return
      /** Trimmed line content. */
      const line = this.#buffer.slice(0, nl).trim()
      this.#buffer = this.#buffer.slice(nl + 1)
      if (line.length === 0 || line.startsWith('Content-Length:')) continue
      this.#pending = this.#pending.then(() => this.#handleLine(line))
    }
  }

  /** Parses and dispatches one JSON-RPC line to `handleMcpJsonRpcRequest`. */
  async #handleLine(line: string): Promise<void> {
    try {
      /** Parsed JSON-RPC request object. */
      const req = JSON.parse(line) as IMcpJsonRpcRequest
      /** Optional response (omitted for notifications). */
      const res = await handleMcpJsonRpcRequest(this.#projectRoot, req)
      if (res !== undefined) process.stdout.write(`${JSON.stringify(res)}\n`)
    } catch (error) {
      /** Parse error response envelope. */
      const errRes: IMcpJsonRpcResponse = {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: error instanceof Error ? error.message : String(error) }
      }
      process.stdout.write(`${JSON.stringify(errRes)}\n`)
    }
  }

  /** Waits for all queued JSON-RPC requests to finish writing before exit. */
  flush(): Promise<void> {
    if (this.#buffer.trim().length > 0) {
      /** Trailing line without a final newline. */
      const tail = this.#buffer.trim()
      this.#buffer = ''
      this.#pending = this.#pending.then(() => this.#handleLine(tail))
    }
    return this.#pending
  }
}

/** Runs the MCP JSON-RPC 2.0 server over `process.stdin` / `process.stdout`. */
export function runMcpStdioServer(projectRoot: string): Promise<void> {
  /** Session runner bound to `projectRoot`. */
  const runner = new McpStdioRunner(projectRoot)
  return new Promise((resolveDone) => attachStdin(runner, resolveDone))
}

/**
 * Feeds stdin chunks to `runner` and calls `resolveDone` once stdin ends and the runner has
 * flushed.
 */
function attachStdin(runner: McpStdioRunner, resolveDone: () => void): void {
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => runner.pushChunk(chunk))
  process.stdin.on('end', () => void runner.flush().then(resolveDone))
}
