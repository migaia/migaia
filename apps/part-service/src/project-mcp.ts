/**
 * MCP endpoint of a hosted project (`POST …/p/:project/mcp`). Each request carries one JSON-RPC 2.0
 * message; the `partom` MCP router answers it against a staged copy of the project's current tree.
 * Read tools are open to every reader. Write tools are offered to callers who may push the tree:
 * they run on the staged copy, and the files they changed are committed through the same path as a
 * tree push (revision check, audit, push budget), with the staged revision as the base. A write
 * that leaves the project with a check error it did not have is refused with `PROJECT_CHECK_FAILED`
 * and commits nothing; errors already there do not block a write.
 */
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { buildGraph, checkProject, parseAddress, scanProject } from '@migaia/part-host'
import {
  handleMcpJsonRpcRequest,
  MCP_READ_TOOLS,
  MCP_WRITE_TOOLS,
  type IAgentChannel,
  type IMcpJsonRpcRequest,
  type IMcpJsonRpcResponse
} from '@migaia/partom-cli'
import { jsonResponse } from './byte-routes-helpers.ts'
import { ERROR_SOURCE } from './error-code.ts'
import { CatalogFailure, Code } from './failure.ts'
import type { IProjectRef } from './project-core.ts'
import { dropStage, stageProject, type IStagedProject } from './project-stage.ts'
import type { ITreeChangeInput } from './project-tree/index.ts'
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

/** Folder names never read back from a staged copy: generated output and installed packages. */
const SKIPPED_DIRS: ReadonlySet<string> = new Set(['node_modules', 'dist'])

/** UTF-8 encoder of changed file contents. */
const ENCODER = new TextEncoder()

/** What a write commit changed, as the tree push path reports it. */
export type IMcpCommit = {
  readonly rev: number
  readonly changed: readonly string[]
  readonly deleted: readonly string[]
}

/**
 * What the route binds for one request: the project's agent channel, whether the caller may push
 * the tree, and the commit through the tree push path (throws `CatalogFailure`).
 */
export type IMcpTreeWriter = {
  /** Channel exchanging focus and activity with the people editing the project. */
  readonly channel: IAgentChannel
  readonly canWrite: () => Promise<boolean>
  readonly commit: (
    base: number,
    changes: readonly ITreeChangeInput[],
    deletes: readonly string[]
  ) => Promise<IMcpCommit>
}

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

/** Tool name of a `tools/call` request, or `''`. */
function toolNameOf(req: IMcpJsonRpcRequest): string {
  return req.method === 'tools/call' ? String(req.params?.name ?? '') : ''
}

/** Arguments of a `tools/call` request, or an empty record. */
function toolArgsOf(req: IMcpJsonRpcRequest): Readonly<Record<string, unknown>> {
  /** Raw arguments. */
  const args = req.params?.arguments
  return args !== null && typeof args === 'object' && !Array.isArray(args)
    ? (args as Record<string, unknown>)
    : {}
}

/**
 * True when answering `req` reads the project: a read tool call, or a resource list or read. Other
 * methods (initialize, lists, prompts, refused tools) never touch the project folder.
 */
function needsProject(req: IMcpJsonRpcRequest): boolean {
  if (req.method.startsWith('resources/')) return true
  return MCP_READ_TOOLS.has(toolNameOf(req))
}

/**
 * Text of every file under `dir` by POSIX path relative to it, leaving out entries whose names
 * start with a dot, installed packages and build output. Iterative and linear in files.
 */
function readFiles(dir: string): Map<string, string> {
  /** Files by relative path. */
  const files = new Map<string, string>()
  /** Folders left to read. */
  const pending = [dir]
  for (let at = 0; at < pending.length; at += 1) {
    /** Folder read now. */
    const folder = pending[at] as string
    for (const entry of readdirSync(folder, { withFileTypes: true })) {
      if (entry.name.startsWith('.') || SKIPPED_DIRS.has(entry.name)) continue
      /** Entry path. */
      const path = join(folder, entry.name)
      if (entry.isDirectory()) pending.push(path)
      else if (entry.isFile())
        files.set(relative(dir, path).split('\\').join('/'), readFileSync(path, 'utf8'))
    }
  }
  return files
}

/** Files of `after` that are new or differ from `before`, and paths of `before` gone from `after`. */
function diffFiles(
  before: ReadonlyMap<string, string>,
  after: ReadonlyMap<string, string>
): { readonly changes: ITreeChangeInput[]; readonly deletes: string[] } {
  /** Created or changed files. */
  const changes: ITreeChangeInput[] = []
  for (const [path, text] of after)
    if (before.get(path) !== text) changes.push({ path, bytes: ENCODER.encode(text) })
  /** Removed paths. */
  const deletes: string[] = []
  for (const path of before.keys()) if (!after.has(path)) deletes.push(path)
  return { changes, deletes }
}

/** Tool error response carrying the coded catalog refusal `failure`. */
function failureResult(id: IMcpJsonRpcResponse['id'], failure: CatalogFailure): Response {
  /** Error payload, with the extra fields (`currentRev`, `conflicts`, …). */
  const payload = {
    source: ERROR_SOURCE,
    code: failure.code,
    message: failure.message,
    ...failure.extra
  }
  return jsonResponse({
    jsonrpc: '2.0',
    id,
    result: { isError: true, content: [{ type: 'text', text: JSON.stringify(payload, null, 2) }] }
  })
}

/** `response` with one more text block holding the commit. */
function withCommit(response: IMcpJsonRpcResponse, commit: IMcpCommit): IMcpJsonRpcResponse {
  /** Tool result of the response. */
  const result = response.result as { readonly content: readonly unknown[] }
  return {
    ...response,
    result: {
      ...result,
      content: [
        ...result.content,
        { type: 'text', text: JSON.stringify({ committed: commit }, null, 2) }
      ]
    }
  }
}

/**
 * `response` with every path under the staging folder `root` written relative to the project folder
 * `dir` inside it (`pages/home.json`, `../lib/...` for a staged library). The staging folder is a
 * server detail that changes per call; the agent addresses files inside the project.
 */
function withoutStagePaths(
  response: IMcpJsonRpcResponse,
  root: string,
  dir: string
): IMcpJsonRpcResponse {
  /** Response as JSON text; folder names never need JSON escaping (temp folder of this server). */
  const text = JSON.stringify(response)
  if (!text.includes(root)) return response
  return JSON.parse(stageRelative(text, root, dir)) as IMcpJsonRpcResponse
}

/** `text` with paths under the staging folder `root` written relative to the project folder `dir`. */
function stageRelative(text: string, root: string, dir: string): string {
  return text.replaceAll(`${dir}/`, '').replaceAll(dir, '.').replaceAll(`${root}/`, '../')
}

/**
 * Check errors of the project in `dir`, one line each: graph problems and error findings of
 * `checkProject`, as `project_check` reports them. A project that does not scan at all has its scan
 * error as its one line. Lines repeat when the project has the same error twice.
 */
async function projectErrors(dir: string): Promise<string[]> {
  /** Error lines in report order. */
  const errors: string[] = []
  try {
    /** Scanned project. */
    const project = await scanProject(dir)
    for (const problem of buildGraph(project).problems) errors.push(problem)
    for (const finding of checkProject(project))
      if (finding.level === 'error') errors.push(`${finding.path}: ${finding.message}`)
  } catch (error) {
    errors.push(error instanceof Error ? error.message : String(error))
  }
  return errors
}

/** Old and new id of the unit a `rename` call renames. */
type IRenamedId = { readonly from: string; readonly to: string }

/** Ids of the unit `req` renames, or undefined when it is not a `rename` call. */
function renamedIdOf(req: IMcpJsonRpcRequest): IRenamedId | undefined {
  if (toolNameOf(req) !== 'rename') return undefined
  /** Call arguments; the router already refused a call whose addresses do not parse. */
  const args = toolArgsOf(req)
  return {
    from: parseAddress(String(args.address)).id,
    to: parseAddress(String(args.to)).id
  }
}

/** Stands for the old or the new id of a renamed unit in `renamedForm`; no error text holds it. */
const RENAMED_ID = '\u0000'

/**
 * `line` with every whole-word old or new id of the renamed unit written as one placeholder. A
 * rename changes an error's text only where it names the unit, from the old id to the new, and may
 * leave a name as it was (a quoted path the rename does not follow, a unit of another kind with the
 * same id). So an error before and after a rename has the same form, while an error that reads
 * differently anywhere else does not. Ids are kebab-case: a word is a run of `[A-Za-z0-9_-]`, and
 * ids hold no pattern characters other than `-`.
 */
function renamedForm(line: string, renamed: IRenamedId): string {
  /** Whole-word old or new id. */
  const pattern = new RegExp(
    `(?<![A-Za-z0-9_-])(?:${renamed.from}|${renamed.to})(?![A-Za-z0-9_-])`,
    'g'
  )
  return line.replace(pattern, RENAMED_ID)
}

/**
 * Lines of `after` that `before` did not have, counting repeats, so one more copy of an error is a
 * new error. Across a rename lines are compared in `renamedForm`; otherwise as they are.
 */
function newErrors(
  before: readonly string[],
  after: readonly string[],
  renamed: IRenamedId | undefined
): string[] {
  /** Earlier lines not yet matched, by form. */
  const left = new Map<string, number>()
  for (const line of before) {
    /** Form of the earlier line. */
    const form = renamed === undefined ? line : renamedForm(line, renamed)
    left.set(form, (left.get(form) ?? 0) + 1)
  }
  /** New lines. */
  const added: string[] = []
  for (const line of after) {
    /** Form of the line now. */
    const form = renamed === undefined ? line : renamedForm(line, renamed)
    /** Earlier lines of that form not yet matched. */
    const count = left.get(form) ?? 0
    if (count > 0) left.set(form, count - 1)
    else added.push(line)
  }
  return added
}

/** Puts the files of `before` that the tool changed (`diff`) back into `dir`. */
function restoreFiles(
  dir: string,
  before: ReadonlyMap<string, string>,
  diff: { readonly changes: readonly ITreeChangeInput[]; readonly deletes: readonly string[] }
): void {
  for (const change of diff.changes) {
    /** Text before the tool; undefined for a file the tool created. */
    const text = before.get(change.path)
    if (text === undefined) rmSync(join(dir, change.path), { force: true })
    else writeFileSync(join(dir, change.path), text)
  }
  for (const path of diff.deletes) {
    mkdirSync(dirname(join(dir, path)), { recursive: true })
    writeFileSync(join(dir, path), before.get(path) as string)
  }
}

/**
 * Check errors the write tool added to the staged project in `dir`, whose files before the tool
 * were `before`. A project without errors after the tool costs one scan. Otherwise the changed
 * files are put back to scan the project as it was, and the errors it already had are left out
 * (`newErrors`). The stage is dropped after the answer, so the commit uses `diff` and never reads
 * it again.
 */
async function addedErrors(
  dir: string,
  before: ReadonlyMap<string, string>,
  diff: { readonly changes: readonly ITreeChangeInput[]; readonly deletes: readonly string[] },
  renamed: IRenamedId | undefined
): Promise<string[]> {
  /** Errors after the tool. */
  const after = await projectErrors(dir)
  if (after.length === 0) return []
  restoreFiles(dir, before, diff)
  return newErrors(await projectErrors(dir), after, renamed)
}

/** True when `response` is a tool error. */
function isToolError(response: IMcpJsonRpcResponse): boolean {
  return (response.result as { readonly isError?: boolean } | undefined)?.isError === true
}

/** Answers MCP requests for hosted projects. */
export class ProjectMcpService {
  /**
   * Answers the JSON-RPC message in `request` for project `ref`: `200` with the JSON-RPC response,
   * `202` without a body for a notification. Write tools run only when `writer` allows them. A
   * staged copy is removed after the answer.
   */
  async handle(
    kv: ICatalogKv,
    ref: IProjectRef,
    request: Request,
    writer: IMcpTreeWriter
  ): Promise<Response> {
    /** Message. */
    const message = parseMessage(await request.text())
    if (message === undefined) return rpcError(JsonRpcCode.parseError, JsonRpcText.parseError)
    if (typeof message.method !== 'string')
      return rpcError(JsonRpcCode.invalidRequest, JsonRpcText.invalidRequest)
    /** Typed request. */
    const req = message as IMcpJsonRpcRequest
    /** Whether this request may write: a write tool call or a tool list of a writer. */
    const wantsWrite = req.method === 'tools/list' || MCP_WRITE_TOOLS.has(toolNameOf(req))
    /** Whether the caller may push the tree. */
    const canWrite = wantsWrite && (await writer.canWrite())
    if (canWrite && req.method === 'tools/call') return this.#write(kv, ref, req, writer)
    if (!needsProject(req)) return this.#answer(undefined, req, !canWrite, writer.channel)
    /** Staged project tree. */
    const staged = await stageProject(kv, ref, true)
    try {
      return await this.#answer(staged, req, true, writer.channel)
    } finally {
      dropStage(staged)
    }
  }

  /**
   * Runs the router on the `staged` project (none for requests that read no project; read-only or
   * not) with the project's agent `channel` and answers, naming files inside the project.
   */
  async #answer(
    staged: IStagedProject | undefined,
    req: IMcpJsonRpcRequest,
    readOnly: boolean,
    channel: IAgentChannel
  ): Promise<Response> {
    /** Router response; undefined for a notification. */
    const response = await handleMcpJsonRpcRequest(staged?.dir ?? '', req, {
      readOnly,
      local: false,
      channel
    })
    if (response === undefined) return new Response(null, { status: 202 })
    return jsonResponse(
      staged === undefined ? response : withoutStagePaths(response, staged.root, staged.dir)
    )
  }

  /**
   * Runs write tool `req` on a staged copy and commits the files it changed with the staged
   * revision as the base. A `baseRev` argument other than the staged revision, and every refusal of
   * the commit, is a tool error; the project is then unchanged.
   */
  async #write(
    kv: ICatalogKv,
    ref: IProjectRef,
    req: IMcpJsonRpcRequest,
    writer: IMcpTreeWriter
  ): Promise<Response> {
    /** Staged project tree. */
    const staged = await stageProject(kv, ref, true)
    try {
      /** Revision the agent read, when it gave one. */
      const baseRev = toolArgsOf(req).baseRev
      if (baseRev !== undefined && baseRev !== staged.rev)
        return failureResult(
          req.id ?? null,
          new CatalogFailure(Code.projectRevisionConflict, {
            extra: { currentRev: staged.rev, base: baseRev }
          })
        )
      /** Files before the tool. */
      const before = readFiles(staged.dir)
      /** Router response. */
      const response = await handleMcpJsonRpcRequest(staged.dir, req, {
        local: false,
        channel: writer.channel
      })
      if (response === undefined) return new Response(null, { status: 202 })
      /** Response naming files inside the project. */
      const answer = withoutStagePaths(response, staged.root, staged.dir)
      if (isToolError(answer)) return jsonResponse(answer)
      /** Files the tool changed. */
      const diff = diffFiles(before, readFiles(staged.dir))
      if (diff.changes.length === 0 && diff.deletes.length === 0) return jsonResponse(answer)
      /** Check errors the tool added; a write may keep the project's errors, never add one. */
      const added = await addedErrors(staged.dir, before, diff, renamedIdOf(req))
      if (added.length > 0)
        return failureResult(
          req.id ?? null,
          new CatalogFailure(Code.projectCheckFailed, {
            extra: { errors: added.map((line) => stageRelative(line, staged.root, staged.dir)) }
          })
        )
      return jsonResponse(
        withCommit(answer, await writer.commit(staged.rev, diff.changes, diff.deletes))
      )
    } catch (error) {
      if (error instanceof CatalogFailure) return failureResult(req.id ?? null, error)
      throw error
    } finally {
      dropStage(staged)
    }
  }
}
