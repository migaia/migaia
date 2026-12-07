/**
 * Model Context Protocol (MCP) JSON-RPC 2.0 router and stdio server (`@migaia/partom-cli`): Exposes
 * `tools/*`, `resources/*`, and `prompts/*` backed by `mcp-tools.ts`.
 */
import { PartCliErrorCode } from './error-code.ts'
import { DevServerAgentChannel, type IAgentChannel } from './agent-report.ts'
import { createPartCliError, PartCliText } from './errors.ts'
import {
  executeMcpTool,
  listMcpResources,
  MCP_PROMPTS,
  MCP_TOOL_DEFS,
  readMcpResource,
  type IMcpPromptDef,
  type IMcpToolDef
} from './mcp-tools.ts'

export {
  executeMcpTool,
  listMcpResources,
  MCP_PROMPTS,
  MCP_TOOL_DEFS,
  readMcpResource,
  type IMcpPromptDef,
  type IMcpToolDef
}

/**
 * Tools a read-only server offers: catalog, graph queries, contracts, the project check, the
 * integration list, and `graph_focus`, which reads where a person pointed the agent. Writing tools
 * are left out.
 */
export const MCP_READ_TOOLS: ReadonlySet<string> = new Set([
  'graph_overview',
  'graph_find',
  'graph_node',
  'graph_part',
  'graph_store',
  'graph_resource',
  'graph_context',
  'graph_event',
  'graph_trace',
  'graph_impact',
  'catalog_parts',
  'catalog_steps',
  'catalog_units',
  'catalog_integrations',
  'project_integrations',
  'contract_get',
  'project_check',
  'graph_focus',
  'preview_problems'
])

/** Tools that change project files; a writer on a remote server may run them. */
export const MCP_WRITE_TOOLS: ReadonlySet<string> = new Set([
  'edit_node',
  'edit_unit_config',
  'create_unit',
  'remove_unit',
  'rename',
  'edit_integration'
])

/**
 * Tools that need a channel to the editing people: a local dev server, or a channel a hosted server
 * passes.
 */
export const MCP_LOCAL_TOOLS: ReadonlySet<string> = new Set(['graph_focus', 'preview_problems'])

/**
 * How `handleMcpJsonRpcRequest` serves: `readOnly` offers and runs only `MCP_READ_TOOLS`; `local:
 * false` (a server apart from any dev server) neither offers nor runs `MCP_LOCAL_TOOLS` unless it
 * passes `channel`, its own way to exchange focus and activity with the people editing the
 * project.
 */
export type IMcpServeOptions = {
  readonly readOnly?: boolean
  readonly local?: boolean
  readonly channel?: IAgentChannel
}

/** Agent channel of a request: the given one, the dev server when local, else none. */
function channelOf(projectRoot: string, options: IMcpServeOptions): IAgentChannel | null {
  if (options.channel !== undefined) return options.channel
  return options.local === false ? null : new DevServerAgentChannel(projectRoot)
}

/** True when `name` is offered under `options`. */
function isOffered(name: string, options: IMcpServeOptions): boolean {
  if (options.readOnly === true && !MCP_READ_TOOLS.has(name)) return false
  return options.local !== false || options.channel !== undefined || !MCP_LOCAL_TOOLS.has(name)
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

/** Formats a thrown coded error as structured JSON text for MCP tool/resource error responses. */
function formatMcpErrorPayload(error: unknown): string {
  const errObj = error as {
    readonly source?: string
    readonly code?: string
    readonly message?: string
    readonly suggestions?: readonly string[]
    readonly referrers?: readonly string[]
  }
  if (typeof errObj?.code === 'string') {
    return JSON.stringify(
      {
        source: errObj.source ?? 'part.host',
        code: errObj.code,
        message: errObj.message ?? String(error),
        ...(errObj.suggestions === undefined ? {} : { suggestions: errObj.suggestions }),
        ...(errObj.referrers === undefined ? {} : { referrers: errObj.referrers })
      },
      null,
      2
    )
  }
  return error instanceof Error ? error.message : String(error)
}

/** Tool error result of `error`, as `tools/call` returns a failed tool. */
function toolErrorResult(id: string | number | null, error: unknown): IMcpJsonRpcResponse {
  return {
    jsonrpc: '2.0',
    id,
    result: { isError: true, content: [{ type: 'text', text: formatMcpErrorPayload(error) }] }
  }
}

/**
 * Handles one JSON-RPC 2.0 MCP request and returns a response (or `undefined` for notifications).
 * With `options.readOnly` only `MCP_READ_TOOLS` are listed and run; another tool returns the tool
 * error `MCP_TOOL_READ_ONLY` without running. With `options.local === false` the local-only tools
 * are not listed and return `MCP_TOOL_LOCAL_ONLY`, and no activity is reported to a dev server.
 */
export async function handleMcpJsonRpcRequest(
  projectRoot: string,
  req: IMcpJsonRpcRequest,
  options: IMcpServeOptions = {}
): Promise<IMcpJsonRpcResponse | undefined> {
  // JSON-RPC notifications get no response.
  if (req.method.startsWith('notifications/')) return undefined
  /** JSON-RPC request correlation id. */
  const id = req.id ?? null
  if (req.method === 'initialize') {
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: '2024-11-05',
        capabilities: { tools: {}, resources: {}, prompts: {} },
        serverInfo: { name: 'partom-mcp', version: '0.2.0' }
      }
    }
  }
  if (req.method === 'ping') return { jsonrpc: '2.0', id, result: {} }
  if (req.method === 'tools/list') {
    /** Tools offered in this mode. */
    const tools = MCP_TOOL_DEFS.filter((tool) => isOffered(tool.name, options))
    return { jsonrpc: '2.0', id, result: { tools } }
  }
  if (req.method === 'resources/list') {
    const resources = await listMcpResources(projectRoot)
    return { jsonrpc: '2.0', id, result: { resources } }
  }
  if (req.method === 'resources/read') {
    const uri = typeof req.params?.uri === 'string' ? req.params.uri : ''
    try {
      const content = await readMcpResource(projectRoot, uri)
      return { jsonrpc: '2.0', id, result: { contents: [content] } }
    } catch (error) {
      return { jsonrpc: '2.0', id, error: { code: -32602, message: formatMcpErrorPayload(error) } }
    }
  }
  if (req.method === 'prompts/list') {
    return { jsonrpc: '2.0', id, result: { prompts: MCP_PROMPTS } }
  }
  if (req.method === 'prompts/get') {
    const promptArgs = req.params?.arguments as Record<string, unknown> | undefined
    const goal = typeof promptArgs?.goal === 'string' ? promptArgs.goal : 'your target'
    return {
      jsonrpc: '2.0',
      id,
      result: {
        description: 'Progressive-disclosure agent workflow for Tianshu projects',
        messages: [
          {
            role: 'user',
            content: {
              type: 'text',
              text: `Goal: ${goal}\n1. Locate via graph_find.\n2. Inspect contract via contract_get or resources/read.\n3. Preview changes with dryRun: true.\n4. Apply and run project_check.`
            }
          }
        ]
      }
    }
  }
  if (req.method === 'tools/call') {
    const toolName = typeof req.params?.name === 'string' ? req.params.name : ''
    const toolArgs =
      req.params?.arguments !== null &&
      typeof req.params?.arguments === 'object' &&
      !Array.isArray(req.params?.arguments)
        ? (req.params.arguments as Record<string, unknown>)
        : {}
    if (options.readOnly === true && !MCP_READ_TOOLS.has(toolName))
      return toolErrorResult(
        id,
        createPartCliError(PartCliErrorCode.mcpToolReadOnly, PartCliText.mcpToolReadOnly(toolName))
      )
    if (!isOffered(toolName, options))
      return toolErrorResult(
        id,
        createPartCliError(
          PartCliErrorCode.mcpToolLocalOnly,
          PartCliText.mcpToolLocalOnly(toolName)
        )
      )
    try {
      const data = await executeMcpTool(
        projectRoot,
        toolName,
        toolArgs,
        channelOf(projectRoot, options)
      )
      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] }
      }
    } catch (error) {
      return toolErrorResult(id, error)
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
      const nl = this.#buffer.indexOf('\n')
      if (nl < 0) return
      const line = this.#buffer.slice(0, nl).trim()
      this.#buffer = this.#buffer.slice(nl + 1)
      if (line.length === 0 || line.startsWith('Content-Length:')) continue
      this.#pending = this.#pending.then(() => this.#handleLine(line))
    }
  }

  /** Parses and dispatches one JSON-RPC line to `handleMcpJsonRpcRequest`. */
  async #handleLine(line: string): Promise<void> {
    try {
      const req = JSON.parse(line) as IMcpJsonRpcRequest
      const res = await handleMcpJsonRpcRequest(this.#projectRoot, req)
      if (res !== undefined) process.stdout.write(`${JSON.stringify(res)}\n`)
    } catch (error) {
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
      const tail = this.#buffer.trim()
      this.#buffer = ''
      this.#pending = this.#pending.then(() => this.#handleLine(tail))
    }
    return this.#pending
  }
}

/** Runs the MCP JSON-RPC 2.0 server over `process.stdin` / `process.stdout`. */
export function runMcpStdioServer(projectRoot: string): Promise<void> {
  const runner = new McpStdioRunner(projectRoot)
  return new Promise((resolveDone) => attachStdin(runner, resolveDone))
}

/** Feeds stdin chunks to `runner` and resolves once stdin ends and all responses flush. */
function attachStdin(runner: McpStdioRunner, resolveDone: () => void): void {
  process.stdin.setEncoding('utf8')
  process.stdin.on('data', (chunk: string) => runner.pushChunk(chunk))
  process.stdin.on('end', () => void runner.flush().then(resolveDone))
}
