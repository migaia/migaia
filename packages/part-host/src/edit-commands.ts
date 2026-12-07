/**
 * Shared deterministic edit command engine (`framework/edit-commands.ts`): Used identically by CLI
 * (`partom edit`), MCP (`edit_node` / `edit_unit_config`), and Studio dev server (`POST
 * /__part/edit`).
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { rewriteConfig } from './config-rewrite.ts'
import { executeColumnsFromSource, executeGenerateForm } from './edit-data.ts'
import {
  executeSetI18nText,
  type II18nEditTarget,
  type II18nPreviousTarget
} from './edit-messages.ts'
import {
  applyPageNodeCommand,
  NODE_LAYER_KEYS,
  requireString,
  type INodeLayerKey,
  type ISlotCatalog,
  type ITreeEditOutcome
} from './edit-tree.ts'
import {
  assertFragmentIdFree,
  executeSetFragmentConfig,
  FRAGMENT_PAGE_PREFIX,
  openFragmentFile,
  writeFragmentFile
} from './edit-fragments.ts'
import { executeSetPage } from './edit-page.ts'
import { slotNamesOf, type IEditCommandOptions } from './edit-slots.ts'
import { stampPartMajors } from './part-migrate.ts'
import { executeSetResourceRequest } from './edit-resource-request.ts'
import { assertConfigExports, executeSetUnitSource } from './edit-unit-source.ts'
import { createHostError, HostErrorCode } from './error-code.ts'
import { LAYOUT_PAGE_PREFIX } from './node-layout.ts'
import type { IPage, IProject } from './scan.ts'
import { readModule } from './static-read.ts'
import { hostErrorText, PROJECT_CONFIG_FILE } from './text.ts'
import { openLayoutTreePage, resolveUnitSourceFile, UNIT_KIND_TO_FOLDER } from './unit-files.ts'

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
  'set-unit-config': 'set-unit-config',
  'set-project-config': 'set-project-config',
  'set-page': 'set-page',
  'set-unit-source': 'set-unit-source',
  'set-resource-request': 'set-resource-request',
  'columns-from-source': 'columns-from-source',
  'generate-form': 'generate-form'
} as const

/** Union of all supported edit command names. */
export type IEditCommandName = keyof typeof EDIT_COMMANDS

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
  /** Value a single-value tree edit replaced (`null` when absent), for undo. */
  readonly previousValue?: unknown
  /**
   * Replaced values for undo: per touched node id for `batch-nodes`, per locale for
   * `set-i18n-text`.
   */
  readonly previousValues?: Readonly<Record<string, unknown>>
  readonly previousTarget?: II18nPreviousTarget
  /** Model fields `generate-form` left out because their type has no single control. */
  readonly skipped?: readonly string[]
}

/**
 * Executes `set-project-config`: the keys of `payload.config` replace the same keys of the plain
 * literal passed to `defineProjectConfig(...)` in `part.config.ts`; every other key stays. A
 * missing config file or a config that is not a plain literal is refused.
 */
function executeSetProjectConfig(
  projectRoot: string,
  payload: Readonly<Record<string, unknown>>
): IEditCommandResult {
  /** Keys to replace in the project config. */
  const incoming = payload.config
  if (incoming === null || typeof incoming !== 'object' || Array.isArray(incoming)) {
    throw createHostError(
      HostErrorCode.EDIT_INVALID_COMMAND,
      hostErrorText.editInvalidCommand('set-project-config', 'missing required object "config"')
    )
  }
  /** The project's config file. */
  const file = join(projectRoot, PROJECT_CONFIG_FILE)
  if (!existsSync(file)) {
    throw createHostError(
      HostErrorCode.EDIT_TARGET_NOT_FOUND,
      hostErrorText.editTargetNotFound('config', PROJECT_CONFIG_FILE)
    )
  }
  /** Current config literal, read statically. */
  const current = readModule(file).define?.config ?? {}
  rewriteConfig(file, { ...current, ...(incoming as Record<string, unknown>) })
  return { ok: true, command: 'set-project-config', file, files: [file] }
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
  /** Static facts of the unit module. */
  const facts = readModule(file)
  /** Final config object written into `defineXXX(...)`. */
  let nextConfig: Record<string, unknown> = incoming
  if (payload.merge === true) {
    nextConfig = { ...facts.define?.config, ...incoming }
    delete nextConfig.kind
  }
  assertConfigExports('set-unit-config', nextConfig, facts.exports)
  rewriteConfig(file, nextConfig)
  return { ok: true, command: 'set-unit-config', kind, id, file, files: [file] }
}

/** Slot catalog of a scanned project, or `undefined` when the caller passed no project. */
function slotCatalogOf(project: IProject | undefined): ISlotCatalog | undefined {
  return project === undefined ? undefined : (node) => slotNamesOf(project, node)
}

/**
 * Executes one deterministic edit command against `projectRoot` and writes updated
 * page/fragment/unit files. Throws coded `part.host` errors preserving `cause` on invalid commands,
 * missing targets, or write failures. `options.project` (see `editOptionsFor`) is required by tree
 * edits that place a node into a slot.
 */
export function executeEditCommand(
  projectRoot: string,
  command: string,
  payload: Readonly<Record<string, unknown>>,
  options: IEditCommandOptions = {}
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
    return payload.kind === 'fragment'
      ? executeSetFragmentConfig(projectRoot, payload)
      : executeSetUnitConfig(projectRoot, payload)
  }
  if (command === 'set-project-config') {
    return executeSetProjectConfig(projectRoot, payload)
  }
  if (command === 'set-i18n-text') {
    return executeSetI18nText(projectRoot, payload)
  }
  if (command === 'set-page') {
    return executeSetPage(projectRoot, payload)
  }
  if (command === 'set-unit-source') {
    return executeSetUnitSource(projectRoot, payload)
  }
  if (command === 'set-resource-request') {
    return executeSetResourceRequest(projectRoot, payload)
  }
  // A node the editor inserts is written for the current major of its part.
  if (command === 'add-node' && options.project !== undefined && payload.node !== undefined)
    payload = { ...payload, node: stampPartMajors(options.project, payload.node) }
  if (command === 'columns-from-source')
    return executeColumnsFromSource(projectRoot, payload, options.project, (next, nextPayload) =>
      executeEditCommand(projectRoot, next, nextPayload, options)
    )
  if (command === 'generate-form')
    return executeGenerateForm(projectRoot, payload, options.project, (next, nextPayload) =>
      executeEditCommand(projectRoot, next, nextPayload, options)
    )
  /** Target page id (`pages/<page>.json`, or `layout:<id>` for a layout tree). */
  const pageId = requireString(payload, 'page', command)
  /** Slot catalog for slot edits. */
  const catalog = slotCatalogOf(options.project)
  if (command === 'wrap-fragment' && payload.mode === 'extract')
    assertFragmentIdFree(projectRoot, requireString(payload, 'fragmentId', command))
  if (pageId.startsWith(FRAGMENT_PAGE_PREFIX)) {
    return executeFragmentTreeCommand(
      projectRoot,
      command as IEditCommandName,
      pageId,
      payload,
      catalog
    )
  }
  if (pageId.startsWith(LAYOUT_PAGE_PREFIX)) {
    return executeLayoutTreeCommand(
      projectRoot,
      command as IEditCommandName,
      pageId,
      payload,
      catalog
    )
  }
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
    payload,
    catalog
  )
  /** Clean page object without the transient `path` property. */
  const persistedPage: Record<string, unknown> = { ...outcome.page }
  delete persistedPage.path
  /** Fragment file a `wrap-fragment` edit created, written before the page that uses it. */
  const fragmentFile = writeCreatedFragment(projectRoot, outcome)
  writeFileSync(pageFile, `${JSON.stringify(persistedPage, null, 2)}\n`)
  return treeEditResult(command as IEditCommandName, pageId, pageFile, outcome, fragmentFile)
}

/**
 * Runs a tree command on the metadata tree of `layouts/<id>.ts`, addressed as page `layout:<id>`,
 * through the same tree editor as pages, and writes only the changed literal text back. Throws
 * `EDIT_TARGET_NOT_FOUND` for an unknown layout or one without a tree, before touching any file.
 */
function executeLayoutTreeCommand(
  projectRoot: string,
  command: IEditCommandName,
  pageId: string,
  payload: Readonly<Record<string, unknown>>,
  catalog: ISlotCatalog | undefined
): IEditCommandResult {
  /** Layout tree source and file. */
  const { file, source } = openLayoutTreePage(projectRoot, pageId)
  /** Pure tree edit outcome. */
  const outcome = applyPageNodeCommand(
    { id: pageId, path: file, root: source.root() },
    command,
    payload,
    catalog
  )
  /** Fragment file a `wrap-fragment` edit created, written before the layout that uses it. */
  const fragmentFile = writeCreatedFragment(projectRoot, outcome)
  source.write(outcome.page.root as unknown as IPage['root'])
  return treeEditResult(command, pageId, file, outcome, fragmentFile)
}

/**
 * Runs a tree command on the tree of `fragments/<id>.json`, addressed as page `fragment:<id>`,
 * through the same tree editor as pages, and writes the fragment back with only its `root` changed.
 * Throws `EDIT_TARGET_NOT_FOUND` for an unknown fragment before touching any file.
 */
function executeFragmentTreeCommand(
  projectRoot: string,
  command: IEditCommandName,
  pageId: string,
  payload: Readonly<Record<string, unknown>>,
  catalog: ISlotCatalog | undefined
): IEditCommandResult {
  /** Opened fragment file. */
  const { file, definition } = openFragmentFile(
    projectRoot,
    pageId.slice(FRAGMENT_PAGE_PREFIX.length)
  )
  /** Pure tree edit outcome. */
  const outcome = applyPageNodeCommand(
    { id: pageId, path: file, root: definition.root },
    command,
    payload,
    catalog
  )
  /** Fragment file a `wrap-fragment` edit created, written before the fragment that uses it. */
  const fragmentFile = writeCreatedFragment(projectRoot, outcome)
  writeFragmentFile(file, { ...definition, root: outcome.page.root })
  return treeEditResult(command, pageId, file, outcome, fragmentFile)
}

/**
 * Writes the fragment a `wrap-fragment` edit created, when its file does not exist yet, and returns
 * the written path. An extract has already refused a taken id, so its fragment is always written.
 */
function writeCreatedFragment(projectRoot: string, outcome: ITreeEditOutcome): string | undefined {
  if (outcome.createdFragment === undefined) return undefined
  /** Project-local `fragments/` folder path. */
  const fragmentsDir = join(projectRoot, 'fragments')
  /** Target fragment JSON path. */
  const file = join(fragmentsDir, `${outcome.createdFragment.id}.json`)
  if (existsSync(file)) return undefined
  mkdirSync(fragmentsDir, { recursive: true })
  writeFileSync(file, `${JSON.stringify(outcome.createdFragment.definition, null, 2)}\n`)
  return file
}

/** Builds the command result of a tree edit, undo values and a created fragment file included. */
function treeEditResult(
  command: IEditCommandName,
  pageId: string,
  file: string,
  outcome: ITreeEditOutcome,
  fragmentFile: string | undefined
): IEditCommandResult {
  return {
    ok: true,
    command,
    page: pageId,
    file,
    files: fragmentFile === undefined ? [file] : [file, fragmentFile],
    affectedIds: outcome.affectedIds,
    ...(fragmentFile === undefined ? {} : { fragmentFile }),
    ...(outcome.previousValue === undefined ? {} : { previousValue: outcome.previousValue }),
    ...(outcome.previousValues === undefined ? {} : { previousValues: outcome.previousValues })
  }
}
