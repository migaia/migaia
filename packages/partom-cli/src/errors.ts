import { ERROR_SOURCE, type IPartCliErrorCode } from './error-code.ts'

/** Stable messages of `part.cli` errors and usage text. */
export const PartCliText = {
  /** Message of `SYNC_TRANSPORT_UNSUPPORTED`: the catalog transport lacks `operation`. */
  syncTransportUnsupported: (operation: string): string =>
    `catalog transport does not support ${operation}`,
  /** Message of `SYNC_REQUEST_FAILED`: one catalog request and its HTTP status. */
  syncRequestFailed: (request: string, status: number): string => `${request} failed: ${status}`,
  /** Message of `PRESET_STEP_FAILED`: the failed init step and its detail. */
  presetStepFailed: (step: string, detail: string): string =>
    `preset step "${step}" failed: ${detail}`,
  /** Usage printed for invalid arguments. */
  usage:
    'usage: partom doctor [--project <dir>]\n' +
    '       partom check [--project <dir>]\n' +
    '       partom migrate [--project <dir>] [--write]\n' +
    '       partom eject [--project <dir>] --out <dir>\n' +
    '       partom flows [--project <dir>]\n' +
    '       partom generate|dev|build [--project <dir>] [--out <dir>] [--prod]\n' +
    '       partom graph [overview|node|part|resource|store|context|feature|event|trace|impact] ...\n' +
    '       partom types [--project <dir>] [--out <file>]\n' +
    '       partom edit <command> <json> [--project <dir>]\n' +
    '       partom extract <input.tsx> <output-dir> [--library <name>]\n' +
    '       partom import <openapi.json|yaml> --out <dir>\n' +
    '       partom init [--preset <id>] <target-dir> [--install]\n' +
    '       partom preset list|diff [<dir>] [--preset <path>]\n' +
    '       partom link (--code <code> | --org <id> --workspace <id> --project <id>) [--service <url>]\n' +
    '       partom status [--root <dir>]\n' +
    '       partom pull|push|publish|promote|rollback [--service <url>] [--project <dir>]\n' +
    '       partom demo seed [--service <url>] [--origin <url>] [--repo-root <dir>]\n' +
    '       partom skill [--project <dir>] [--out <file> | --dir <folder>]\n' +
    '       partom mcp [--project <dir>]\n' +
    '       partom --version',
  /** Missing config. */
  configNotFound: (dir: string): string => `no partom.config.ts in ${dir}; pass --config <path>`,
  /** Invalid config. */
  configInvalid:
    'partom.config.ts must export default defineProject({ name, plugins: [...], partom: { blueprints: [...] } })',
  /** Missing project dependency. */
  projectDependencyMissing: (name: string): string =>
    `the project cannot resolve ${name}; install it in the project`,
  /** No browser. */
  browserNotFound: 'no browser found; pass --browser <path> or run: partom browser install',
  /** Harness failure. */
  harnessFailed: 'the check page failed to build or run',
  /** Parse failure. */
  parseFailed: (file: string): string => `failed to parse ${file}`,
  /** No free preview port. */
  portInUse: (ports: string): string =>
    `no free port for partom preview (tried ${ports}); pass --port <n>`,
  /** Preview target not in the config. */
  blueprintNotFound: (target: string): string => `no blueprint of the config matches "${target}"`,
  /** Import input is not an OpenAPI 3.x document. */
  importInvalid: (path: string): string => `${path} is not an OpenAPI 3.x document with paths`,
  /** A blueprint left out of `partom types` because it has static errors. */
  typesSkipped: (id: string): string => `partom types: blueprint ${id} has errors and was left out`,
  /** `partom types --check` found the file missing or out of date. */
  typesStale: (path: string): string => `${path} is missing or out of date; run partom types`,
  /** The declaration file was edited by hand. */
  typesTakenOver: (path: string): string => `${path} was edited by hand; delete it to regenerate`,
  /** Doctor child process ended without a result. */
  doctorChildFailed: 'partom doctor ended without a result',
  /** `extract --usage` found no component report in its `--parts` directory. */
  partsReportMissing: (path: string): string =>
    `${path} not found; run partom extract on the components first and pass its --out as --parts`,
  /** Local Vite dev server failed to start or answer `/__part/health`. */
  devServerStartFailed: (origin: string, detail: string): string =>
    `local dev server at ${origin} failed to start: ${detail}`,
  /** `partom graph <subcommand>` invoked without its required positional arguments. */
  graphQueryMissingArgs: (subcommand: string, expected: string): string =>
    `partom graph ${subcommand}: missing required argument; expected: ${expected}`,
  /** `partom graph <subcommand>` matched no entity in the scanned graph. */
  graphQueryNotFound: (subcommand: string, input: string, expected: string): string =>
    `partom graph ${subcommand}: "${input}" matched no graph entry; expected: ${expected}`,
  /** `partom graph <subcommand>` shorthand argument matched multiple graph entries. */
  graphQueryAmbiguous: (
    subcommand: string,
    input: string,
    expected: string,
    candidates: readonly string[]
  ): string =>
    `partom graph ${subcommand}: "${input}" is ambiguous (matches: ${candidates.join(', ')}); expected: ${expected}`,
  /** `partom graph <subcommand>` received an unsupported query kind. */
  graphQueryUnknownSubcommand: (subcommand: string): string =>
    `partom graph: unknown query "${subcommand}"; expected one of: overview, node, part, resource, store, context, feature, event, trace, impact, steps, sources`,
  /** Read-only MCP server asked to run write tool `name`. */
  mcpToolReadOnly: (name: string): string =>
    `MCP tool "${name}" writes to the project; this server is read-only`,
  /** MCP server that runs apart from a local dev server asked to run tool `name` that needs one. */
  mcpToolLocalOnly: (name: string): string =>
    `MCP tool "${name}" needs a local dev server; this server runs apart from one`,
  /** Unknown command. */
  usageInvalid: 'invalid arguments'
} as const

/** Error carrying `(source, code)` without replacing the native error. */
export type IPartCliError = Error & { readonly source: string; readonly code: IPartCliErrorCode }

/** Creates a tagged error; the original failure, when any, stays on `cause`. */
export function createPartCliError(
  code: IPartCliErrorCode,
  message: string,
  cause?: unknown
): IPartCliError {
  /** One construction keeps stack and cause intact. */
  const error = cause === undefined ? new Error(message) : new Error(message, { cause })
  Object.defineProperty(error, 'source', { value: ERROR_SOURCE, enumerable: true })
  Object.defineProperty(error, 'code', { value: code, enumerable: true })
  return error as IPartCliError
}

/** Serializes an error for output with only name, message, source and code; never the stack. */
export function serializeCause(cause: unknown): Record<string, unknown> | undefined {
  if (cause === undefined) return undefined
  if (typeof cause !== 'object' || cause === null) return { name: 'Error', message: String(cause) }
  /** Error-like view of the cause. */
  const value = cause as { name?: unknown; message?: unknown; source?: unknown; code?: unknown }
  return {
    name: typeof value.name === 'string' ? value.name : 'Error',
    message: typeof value.message === 'string' ? value.message : '',
    ...(typeof value.source === 'string' ? { source: value.source } : {}),
    ...(typeof value.code === 'string' ? { code: value.code } : {})
  }
}

/** Messages about blueprint files, shown on parse failures and pull warnings. */
export const BlueprintFileText = {
  /** A blueprint file failed to parse; `message` is the parser's own message. */
  parseFailed: (path: string, message: string): string =>
    `cannot parse blueprint ${path}: ${message}`,
  /** `partom pull` rewrote a JSON5 blueprint as JSON, so its comments are gone. */
  json5Rewritten: (path: string): string =>
    `warning: ${path} was rewritten as formatted JSON; its JSON5 comments were lost`
} as const
