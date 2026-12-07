/** Stable error domain owned by this code table; it names the part command-line tool. */
export const ERROR_SOURCE = 'part.cli'

/** The single declaration site for `part.cli` error codes. Code values are public API. */
export const PartCliErrorCode = {
  /** The project directory has no `partom.config.ts` and no `--config` was given. Exit code 2. */
  configNotFound: 'CONFIG_NOT_FOUND',
  /** The config does not export `{ plugins, blueprints }`; the original error is on `cause`. Exit 2. */
  configInvalid: 'CONFIG_INVALID',
  /**
   * A package the tool loads from the project (part packages, React, ui-sdk testing) cannot be
   * resolved from the project directory. Install it in the project. Exit code 2.
   */
  projectDependencyMissing: 'PROJECT_DEPENDENCY_MISSING',
  /**
   * No browser was found at the explicit path or by automatic lookup. Exit code 2; nothing is
   * downloaded.
   */
  browserNotFound: 'BROWSER_NOT_FOUND',
  /** Building or running the check page failed; the original error is on `cause`. Exit code 2. */
  harnessFailed: 'HARNESS_FAILED',
  /** A source file failed to parse; it is skipped and the run exits 1. */
  parseFailed: 'PARSE_FAILED',
  /**
   * `partom preview` could not listen: the `--port` port, or every port from 4400 to 4419 when no
   * port was given, is taken. Exit code 2; pass a free `--port`.
   */
  portInUse: 'PORT_IN_USE',
  /**
   * The `partom preview` target (a blueprint id or file) matches no blueprint of the config. Exit
   * code 2; check the id or the config's `blueprints` globs.
   */
  blueprintNotFound: 'BLUEPRINT_NOT_FOUND',
  /**
   * `partom import` could not read its input as an OpenAPI 3.x document: the file does not parse,
   * `openapi` does not start with `3.`, or `paths` is missing. The parse error is on `cause`. Exit
   * code 2; nothing is written.
   */
  importInvalid: 'IMPORT_INVALID',
  /**
   * `partom build` found no tag on HEAD (or `--tag` does not name HEAD), or the working tree
   * differs from the tag. Releases are built only from committed tags. Exit code 2; commit and tag
   * first.
   */
  releaseDirty: 'RELEASE_DIRTY',
  /** A release command needs `release.project` in `partom.config.ts` and it is missing. Exit code 2. */
  releaseConfigMissing: 'RELEASE_CONFIG_MISSING',
  /**
   * A catalog request failed on the network or the catalog answered 5xx; the original error or
   * status is on `cause`. Exit code 2; check `--service` and retry.
   */
  serviceUnreachable: 'SERVICE_UNREACHABLE',
  /**
   * The project's catalog transport has no operation for the requested environment action
   * (`publish`, `promote` or `rollback`). Exit code 2; use a catalog that supports environments.
   */
  syncTransportUnsupported: 'SYNC_TRANSPORT_UNSUPPORTED',
  /**
   * A catalog tree or environment request (pull, push, publish, promote, rollback) answered with a
   * non-2xx status; the status is in the message. Exit code 2; check credentials and the project
   * id.
   */
  syncRequestFailed: 'SYNC_REQUEST_FAILED',
  /**
   * One step of `partom init --preset` (render, lock, git, install, or a spawned tool) failed; the
   * target directory was rolled back and the original error is on `cause` when there is one.
   */
  presetStepFailed: 'PRESET_STEP_FAILED',
  /** Command-line usage is invalid. Exit code 2. */
  usageInvalid: 'USAGE_INVALID',
  /** `<workspace>/.partom/` contains more than one of `config.ts` or `config.json`. */
  ambiguousWorkspaceConfig: 'AMBIGUOUS_WORKSPACE_CONFIG',
  /** Attempted to read or write a workspace config outside `<workspace>/.partom/config.{ts,json}`. */
  invalidWorkspaceConfigPath: 'INVALID_WORKSPACE_CONFIG_PATH',
  /** Local Vite dev server failed to listen or answer `/__part/health` within timeout. Exit 2. */
  devServerStartFailed: 'DEV_SERVER_START_FAILED',
  /**
   * A read-only MCP server (the hosted project endpoint of part-service) was asked to run a tool
   * that writes. Returned as a tool error; nothing runs. Change the project through drafts and tree
   * pushes, or use `partom mcp` on a local checkout.
   */
  mcpToolReadOnly: 'MCP_TOOL_READ_ONLY',
  /**
   * An MCP server that does not run next to a local dev server (the hosted project endpoint of
   * part-service) was asked to run a tool that needs one, such as `graph_focus`. Returned as a tool
   * error; nothing runs. Use `partom mcp` beside `partom dev` for these tools.
   */
  mcpToolLocalOnly: 'MCP_TOOL_LOCAL_ONLY'
} as const

/** Value union of every `part.cli` error code. */
export type IPartCliErrorCode = (typeof PartCliErrorCode)[keyof typeof PartCliErrorCode]
