/**
 * Read-only MCP endpoint of a hosted project (`POST …/p/:project/mcp`). Each request carries one
 * JSON-RPC 2.0 message; the `partom` MCP router answers it in read-only mode against a staged copy
 * of the project's current tree. Writes stay on drafts and tree pushes.
 */
import {
  handleMcpJsonRpcRequest,
  MCP_READ_TOOLS,
  type IMcpJsonRpcRequest
} from '@migaia/partom-cli'
import { jsonResponse } from './byte-routes-helpers.ts'
import type { IProjectRef } from './project-core.ts'
import { dropStage, stageProject } from './project-stage.ts'
import type { ICatalogKv } from './store.ts'

/** JSON-RPC 2.0 codes this endpoint answers itself, before the router runs. */
const JsonRpcCode = {
  /** Body is not one JSON object. */
  parseError: -32700,
  /** JSON object without a string `method`. */
  invalidRequest: -32600
} as const

/** Messages of the JSON-RPC errors this endpoint answers itself; JSON-RPC 2.0 wording. */
const JsonRpcText = {
  parseError: 'Parse error',
  invalidRequest: 'Invalid Request'
} as const

/** JSON-RPC error response with no request id. */
function rpcError(code: number, message: string): Response {
  return jsonResponse({ jsonrpc: '2.0', id: null, error: { code, message } })
}

/** The message in `text`, or undefined when it is not one JSON object. */
function parseMessage(text: string): Record<string, unknown> | undefined {
  try {
    /** Parsed body. */
    const value: unknown = JSON.parse(text)
    return value !== null && typeof value === 'object' && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : undefined
  } catch {
    // A body that is not JSON is answered with a JSON-RPC parse error, not thrown.
    return undefined
  }
}

/**
 * True when answering `req` reads the project: a read tool call, or a resource list or read. Other
 * methods (initialize, lists, prompts, refused write tools) never touch the project folder.
 */
function needsProject(req: IMcpJsonRpcRequest): boolean {
  if (req.method.startsWith('resources/')) return true
  return req.method === 'tools/call' && MCP_READ_TOOLS.has(String(req.params?.name ?? ''))
}

/** Answers MCP requests for hosted projects. */
export class ProjectMcpService {
  /**
   * Answers the JSON-RPC message in `request` for project `ref`: `200` with the JSON-RPC response,
   * `202` without a body for a notification. The staged copy is removed after the answer.
   */
  async handle(kv: ICatalogKv, ref: IProjectRef, request: Request): Promise<Response> {
    /** Message. */
    const message = parseMessage(await request.text())
    if (message === undefined) return rpcError(JsonRpcCode.parseError, JsonRpcText.parseError)
    if (typeof message.method !== 'string')
      return rpcError(JsonRpcCode.invalidRequest, JsonRpcText.invalidRequest)
    /** Typed request. */
    const req = message as IMcpJsonRpcRequest
    if (!needsProject(req)) return this.#answer('', req)
    /** Staged project tree. */
    const staged = await stageProject(kv, ref, true)
    try {
      return await this.#answer(staged.dir, req)
    } finally {
      dropStage(staged)
    }
  }

  /** Runs the read-only router on `dir` and turns its answer into a response. */
  async #answer(dir: string, req: IMcpJsonRpcRequest): Promise<Response> {
    /** Router response; undefined for a notification. */
    const response = await handleMcpJsonRpcRequest(dir, req, { readOnly: true })
    return response === undefined ? new Response(null, { status: 202 }) : jsonResponse(response)
  }
}
