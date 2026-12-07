/**
 * Resource request editor (`set-resource-request`): adds or changes an HTTP operation of a resource
 * from its method, address and parameters. The operation's function is generated between marker
 * comments, so a later change replaces exactly that function; the request is recorded under
 * `requests`, the function under `operations` and a read under `reads`. An operation written by
 * hand is never replaced. Every check runs before the write, so a refused request leaves the file
 * unchanged; the result carries the whole previous source for undo.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { configRewriteText } from './config-rewrite.ts'
import type { IResourceRequestSpec } from './define.ts'
import { requireString } from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { readModuleSource } from './static-read.ts'
import { hostErrorText, resourceRequestText } from './text.ts'
import { resolveUnitSourceFile } from './unit-files.ts'

/** Command name, as errors and results name it. */
const COMMAND = 'set-resource-request'

/** Methods a request may use. */
const METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const

/** Methods whose non-address parameters go in the query instead of a JSON body. */
const QUERY_METHODS: ReadonlySet<string> = new Set(['GET', 'DELETE'])

/** Operation name: a lowercase letter, then letters and digits. */
const OP_NAME = /^[a-z][A-Za-z0-9]*$/

/** Parameter name: a plain identifier. */
const PARAM_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/

/** Address: a path or http(s) address without spaces, quotes, backslashes, `*` or template marks. */
const ADDRESS = /^(?:\/|https?:\/\/)[^\s`'"\\$*]*$/

/** `:name` segments of an address. */
const ADDRESS_PARAM = /:([A-Za-z_][A-Za-z0-9_]*)/g

/** Import line giving generated functions their context type. */
const CONTEXT_IMPORT = "import type { IResourceOpContext } from '@migaia/part-runtime'\n"

/** Result of one `set-resource-request` edit. */
export type ISetResourceRequestResult = {
  readonly ok: true
  readonly command: 'set-resource-request'
  readonly kind: 'resource'
  readonly id: string
  readonly file: string
  readonly files: readonly string[]
  /** Whole source text before the edit, for undo through `set-unit-source`. */
  readonly previousValue: string
}

/** Checked request of one edit. */
type IRequestInput = {
  readonly resource: string
  readonly op: string
  readonly read: boolean
  readonly spec: IResourceRequestSpec
}

/** Throws `EDIT_INVALID_COMMAND` with `detail`. */
function refuse(detail: string): never {
  throw createHostError(
    HostErrorCode.EDIT_INVALID_COMMAND,
    hostErrorText.editInvalidCommand(COMMAND, detail)
  )
}

/** Typed parameters of `payload`: a list of plain names, empty when absent. */
function typedParams(payload: Readonly<Record<string, unknown>>): string[] {
  /** Raw list. */
  const raw = payload.params ?? []
  if (!Array.isArray(raw)) return refuse(resourceRequestText.paramInvalid(String(raw)))
  /** Names checked so far. */
  const out: string[] = []
  for (const name of raw) {
    if (typeof name !== 'string' || !PARAM_NAME.test(name))
      refuse(resourceRequestText.paramInvalid(String(name)))
    out.push(name)
  }
  return out
}

/** Reads and checks the payload; address parameters come first in the recorded parameters. */
function requestInput(payload: Readonly<Record<string, unknown>>): IRequestInput {
  /** Resource id. */
  const resource = requireString(payload, 'resource', COMMAND)
  /** Operation name. */
  const op = requireString(payload, 'op', COMMAND)
  if (!OP_NAME.test(op)) refuse(resourceRequestText.opInvalid(op))
  /** Upper-case method. */
  const method = requireString(payload, 'method', COMMAND).toUpperCase()
  if (!(METHODS as readonly string[]).includes(method))
    refuse(resourceRequestText.methodInvalid(method, METHODS))
  /** Address. */
  const path = requireString(payload, 'path', COMMAND).trim()
  if (!ADDRESS.test(path)) refuse(resourceRequestText.pathInvalid(path))
  /** Parameters: the address ones, then the typed ones not already named. */
  const params = [...new Set([...addressParams(path), ...typedParams(payload)])]
  /** True for a read. */
  const read = payload.read === true
  if (read && params.length > 0) refuse(resourceRequestText.readParams(op))
  return {
    resource,
    op,
    read,
    spec: { method, path, ...(params.length > 0 ? { params } : {}) }
  }
}

/** `:name` segments of `path`, in order. */
function addressParams(path: string): string[] {
  return [...path.matchAll(ADDRESS_PARAM)].map((match) => match[1] as string)
}

/** Marker comments around the generated function of `op`. */
function markers(op: string): { readonly start: string; readonly end: string } {
  return { start: `// part:request ${op} start\n`, end: `// part:request ${op} end\n` }
}

/** Template literal text of `path` with each `:name` filled from `args`. */
function addressText(path: string): string {
  /** Address with its parameters filled. */
  const filled = path.replace(ADDRESS_PARAM, '${encodeURIComponent(String(args.$1))}')
  return filled === path ? `'${path}'` : `\`${filled}\``
}

/** Request options text: the method, then the body or the query of `rest`, then the signal. */
function optionsText(spec: IResourceRequestSpec, rest: readonly string[]): string {
  /** Body of a JSON request. */
  const body =
    rest.length > 0 && !QUERY_METHODS.has(spec.method)
      ? `, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ${rest
          .map((name) => `${name}: args.${name}`)
          .join(', ')} })`
      : ''
  return `{ method: '${spec.method}'${body}, signal: opCtx.signal }`
}

/** Generated function of request `spec` for operation `op`, named `name`, between its markers. */
function functionText(op: string, name: string, spec: IResourceRequestSpec): string {
  /** Parameters filled into the address. */
  const inAddress = new Set(addressParams(spec.path))
  /** Parameters sent as the body or the query. */
  const rest = (spec.params ?? []).filter((param) => !inAddress.has(param))
  /** Query string appended for a GET or DELETE with parameters. */
  const query =
    rest.length > 0 && QUERY_METHODS.has(spec.method)
      ? ` + '?' + new URLSearchParams({ ${rest
          .map((param) => `${param}: String(args.${param} ?? '')`)
          .join(', ')} }).toString()`
      : ''
  /** Declared arguments of a call with parameters. */
  const args =
    spec.params === undefined
      ? ''
      : `args: { ${spec.params.map((param) => `readonly ${param}?: unknown`).join('; ')} }, `
  /** Marker comments of the operation. */
  const mark = markers(op)
  return [
    mark.start,
    `/** \`${spec.method} ${spec.path}\` request of operation \`${op}\`, written by the editor. */\n`,
    `export async function ${name}(${args}opCtx: IResourceOpContext): Promise<unknown> {\n`,
    `  return (await opCtx.http.request(${addressText(spec.path)}${query}, ${optionsText(spec, rest)})).data\n`,
    '}\n',
    mark.end
  ].join('')
}

/** `source` with the generated function of `op` replaced by `block`, or appended when absent. */
function withFunction(source: string, op: string, block: string): string {
  /** Marker comments of the operation. */
  const mark = markers(op)
  /** Start of the existing block. */
  const start = source.indexOf(mark.start)
  /** End of the existing block. */
  const end = start < 0 ? -1 : source.indexOf(mark.end, start)
  if (end >= 0) return source.slice(0, start) + block + source.slice(end + mark.end.length)
  return `${source.endsWith('\n') ? source : `${source}\n`}\n${block}`
}

/** `source` with the context type import added when the module does not name the type yet. */
function withContextImport(source: string): string {
  return source.includes('IResourceOpContext') ? source : CONTEXT_IMPORT + source
}

/** Next config of the resource after writing `input` as operation function `name`. */
function nextConfig(
  config: Readonly<Record<string, unknown>>,
  input: IRequestInput,
  name: string
): Record<string, unknown> {
  const { kind: _kind, ...rest } = config
  /** Current reads without the operation. */
  const reads = ((config.reads as readonly string[] | undefined) ?? []).filter(
    (op) => op !== input.op
  )
  return {
    ...rest,
    operations: { ...(config.operations as object | undefined), [input.op]: name },
    reads: input.read ? [...reads, input.op] : reads,
    requests: { ...(config.requests as object | undefined), [input.op]: input.spec }
  }
}

/** Throws unless operation `op` may be written as function `name` in the module `facts` read. */
function assertWritable(
  config: Readonly<Record<string, unknown>>,
  exportsOf: ReadonlySet<string>,
  op: string,
  name: string,
  source: string
): void {
  /** True when the editor wrote the operation before. */
  const ours = source.includes(markers(op).start)
  /** Current operations. */
  const operations = (config.operations ?? {}) as Readonly<Record<string, unknown>>
  if (Object.hasOwn(operations, op) && !ours) refuse(resourceRequestText.handWritten(op))
  if (exportsOf.has(name) && !ours) refuse(resourceRequestText.nameTaken(name))
}

/**
 * Executes `set-resource-request` (`{ resource, op, method, path, params?, read? }`). Refuses bad
 * input and hand-written operations with `EDIT_INVALID_COMMAND` and an unknown resource with
 * `EDIT_TARGET_NOT_FOUND`, writing nothing.
 */
export function executeSetResourceRequest(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): ISetResourceRequestResult {
  /** Checked request. */
  const input = requestInput(payload)
  /** Resource source file. */
  const file = resolveUnitSourceFile(projectRoot, 'resource', input.resource)
  if (file === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('resource', input.resource)
    )
  }
  /** Source before the edit. */
  const previousValue = readFileSync(file, 'utf8')
  /** Static facts of the module. */
  const facts = readModuleSource(file, previousValue)
  /** Current config literal. */
  const config = facts.define?.config ?? {}
  /** Generated function name. */
  const name = `${input.op}Request`
  assertWritable(config, facts.exports, input.op, name, previousValue)
  /** Source with the function written. */
  const written = withFunction(
    withContextImport(previousValue),
    input.op,
    functionText(input.op, name, input.spec)
  )
  writeFileSync(file, configRewriteText(file, written, nextConfig(config, input, name)))
  return {
    ok: true,
    command: COMMAND,
    kind: 'resource',
    id: input.resource,
    file,
    files: [file],
    previousValue
  }
}
