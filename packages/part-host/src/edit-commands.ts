/**
 * Shared deterministic edit command engine (`framework/edit-commands.ts`): Used identically by CLI
 * (`partom edit`), MCP (`edit_node` / `edit_unit_config`), and Studio dev server (`POST
 * /__part/edit`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rewriteConfig } from './config-rewrite.ts'
import {
  executeSetI18nText,
  type II18nEditTarget,
  type II18nPreviousTarget
} from './edit-messages.ts'
import {
  applyPageNodeCommand,
  NODE_LAYER_KEYS,
  requireString,
  type INodeLayerKey
} from './edit-tree.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import type { IPage } from './scan.ts'
import { readModule } from './static-read.ts'
import { hostErrorText } from './text.ts'

export {
  applyPageNodeCommand,
  NODE_LAYER_KEYS,
  type II18nEditTarget,
  type II18nPreviousTarget,
  type INodeLayerKey
}

/** Supported edit command identifiers shared by CLI, MCP, and Studio. */
export const EDIT_COMMANDS = {
  'add-node': 'add-node',
  'remove-node': 'remove-node',
  'move-node': 'move-node',
  'copy-node': 'copy-node',
  'wrap-fragment': 'wrap-fragment',
  'set-prop': 'set-prop',
  'set-layer': 'set-layer',
  'set-i18n-text': 'set-i18n-text',
  'batch-nodes': 'batch-nodes',
  'set-unit-config': 'set-unit-config'
} as const

/** Union of all supported edit command names. */
export type IEditCommandName = keyof typeof EDIT_COMMANDS

/** Mapping from unit kind to project subdirectory for `set-unit-config`. */
const UNIT_KIND_TO_FOLDER: Readonly<Record<string, string>> = {
  store: 'stores',
  derive: 'derives',
  resource: 'resources',
  effect: 'effects',
  errors: 'errors',
  context: 'contexts',
  model: 'models',
  hook: 'hooks',
  helper: 'helpers',
  messages: 'messages',
  layout: 'layouts',
  part: 'parts'
}

/** Result returned by `executeEditCommand`. */
export type IEditCommandResult = {
  readonly ok: true
  readonly command: IEditCommandName
  readonly file: string
  readonly files?: readonly string[]
  readonly page?: string
  readonly kind?: string
  readonly id?: string
  readonly affectedIds?: readonly string[]
  readonly fragmentFile?: string
  readonly messageKey?: string
  readonly messageUnitId?: string
  readonly messageFile?: string
  readonly previousValues?: Readonly<Record<string, string | null>>
  readonly previousTarget?: II18nPreviousTarget
}

/**
 * Resolves an existing unit file path under `<projectRoot>/<folder>/<id>` (`.ts`, `.tsx`, or folder
 * `index`).
 */
function resolveUnitSourceFile(projectRoot: string, kind: string, id: string): string | undefined {
  /** Subdirectory for this unit kind. */
  const folder = UNIT_KIND_TO_FOLDER[kind]
  if (folder === undefined) return undefined
  /** Candidate file locations matching scanner conventions. */
  const candidates = [
    join(projectRoot, folder, `${id}.ts`),
    join(projectRoot, folder, `${id}.tsx`),
    join(projectRoot, folder, id, 'index.tsx'),
    join(projectRoot, folder, id, 'index.ts')
  ]
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate
  }
  return undefined
}

/** Executes `set-unit-config` to update the plain literal config passed to `defineXXX(...)`. */
function executeSetUnitConfig(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): IEditCommandResult {
  /**
   * Target unit kind (`store`, `derive`, `resource`, `effect`, `errors`, `context`, `model`,
   * `hook`, `layout`, ...).
   */
  const kind = requireString(payload, 'kind', 'set-unit-config')
  /** Target unit id within the kind folder. */
  const id = requireString(payload, 'id', 'set-unit-config')
  if (!(kind in UNIT_KIND_TO_FOLDER)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-unit-config', `unsupported unit kind "${kind}"`)
    )
  }
  /** Incoming config object to write or merge. */
  const rawConfig = payload.config
  if (rawConfig === null || typeof rawConfig !== 'object' || Array.isArray(rawConfig)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-unit-config', 'missing required object "config"')
    )
  }
  /** Resolved source file path for this unit. */
  const file = resolveUnitSourceFile(projectRoot, kind, id)
  if (file === undefined) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound(kind, id)
    )
  }
  /** Config patch with redundant `kind` stripped because `defineXXX(...)` injects `kind`. */
  const incoming: Record<string, unknown> = { ...(rawConfig as Record<string, unknown>) }
  delete incoming.kind
  /** Final config object written into `defineXXX(...)`. */
  let nextConfig: Record<string, unknown> = incoming
  if (payload.merge === true) {
    /** Statically read existing config literal for shallow merging. */
    const current = readModule(file).define?.config ?? {}
    nextConfig = { ...current, ...incoming }
    delete nextConfig.kind
  }
  rewriteConfig(file, nextConfig)
  return { ok: true, command: 'set-unit-config', kind, id, file, files: [file] }
}

/**
 * Executes one deterministic edit command against `projectRoot` and writes updated
 * page/fragment/unit files. Throws coded `part.host` errors preserving `cause` on invalid commands,
 * missing targets, or write failures.
 */
export function executeEditCommand(
  projectRoot: string,
  command: string,
  payload: Readonly<Record<string, unknown>>
): IEditCommandResult {
  if (!(command in EDIT_COMMANDS)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand(
        command,
        `expected one of: ${Object.keys(EDIT_COMMANDS).join(', ')}`
      )
    )
  }
  if (command === 'set-unit-config') {
    return executeSetUnitConfig(projectRoot, payload)
  }
  if (command === 'set-i18n-text') {
    return executeSetI18nText(projectRoot, payload)
  }
  /** Target page id (`pages/<page>.json`). */
  const pageId = requireString(payload, 'page', command)
  /** Absolute path to the page JSON file. */
  const pageFile = join(projectRoot, 'pages', `${pageId}.json`)
  if (!existsSync(pageFile)) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('page', pageId)
    )
  }
  /** Parsed existing page definition. */
  let parsedPage: IPage
  try {
    parsedPage = JSON.parse(readFileSync(pageFile, 'utf8')) as IPage
  } catch (error) {
    throw createHostError(
      HostErrorCode.PARSE_FAILED,
      hostErrorText.parseFailed(pageFile, 'invalid page JSON'),
      error
    )
  }
  /** Pure tree edit outcome. */
  const outcome = applyPageNodeCommand(
    { ...parsedPage, path: `pages/${pageId}.json` },
    command,
    payload
  )
  /** Clean page object without the transient `path` property. */
  const persistedPage: Record<string, unknown> = { ...outcome.page }
  delete persistedPage.path
  writeFileSync(pageFile, `${JSON.stringify(persistedPage, null, 2)}\n`)

  /** Optional local fragment file path written when `wrap-fragment` creates a new fragment. */
  let fragmentFile: string | undefined
  if (outcome.createdFragment !== undefined) {
    /** Project-local `fragments/` folder path. */
    const fragmentsDir = join(projectRoot, 'fragments')
    /** Target fragment JSON path. */
    const candidateFile = join(fragmentsDir, `${outcome.createdFragment.id}.json`)
    if (!existsSync(candidateFile)) {
      mkdirSync(fragmentsDir, { recursive: true })
      writeFileSync(
        candidateFile,
        `${JSON.stringify(outcome.createdFragment.definition, null, 2)}\n`
      )
      fragmentFile = candidateFile
    }
  }
  return {
    ok: true,
    command: command as IEditCommandName,
    page: pageId,
    file: pageFile,
    files: fragmentFile === undefined ? [pageFile] : [pageFile, fragmentFile],
    affectedIds: outcome.affectedIds,
    ...(fragmentFile === undefined ? {} : { fragmentFile })
  }
}
