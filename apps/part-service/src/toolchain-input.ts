/**
 * Reads and checks the toolchain a project scaffold or a monorepo workspace asks for: package
 * manager, lint and format tools, bun's own tools, path aliases, package registries and git
 * settings. One reader serves both, so a workspace root accepts exactly what a project does.
 */
import { inputIssue } from './byte-routes-helpers.ts'
import { readGitSettings, readRegistries } from './project-config-files.ts'
import type { IWorkspaceMonorepoInput } from '@migaia/part-contract/commands'
import { isProjectPackageManager, type IProjectScaffoldInput } from './project-starter.ts'
import type { ICatalogKv } from './store.ts'
import { OrgText, StoreKey } from './text.ts'

/**
 * Toolchain choices of an `applyScaffold` payload: package manager, lint, format and path aliases.
 * Throws `COMMAND_INPUT_INVALID` for a package manager the platform does not offer or aliases that
 * are not string patterns to `./` targets.
 */
export function readToolchain(
  payload: Readonly<Record<string, unknown>>
): Partial<IProjectScaffoldInput> {
  if (payload.packageManager !== undefined && !isProjectPackageManager(payload.packageManager))
    throw inputIssue('packageManager', OrgText.packageManagerInvalid)
  /** Raw aliases. */
  const aliases = payload.pathAliases
  if (aliases !== undefined && !isPathAliasMap(aliases))
    throw inputIssue('pathAliases', OrgText.pathAliasesInvalid)
  return {
    ...(payload.packageManager !== undefined ? { packageManager: payload.packageManager } : {}),
    ...(typeof payload.lint === 'boolean' ? { lint: payload.lint } : {}),
    ...(typeof payload.format === 'boolean' ? { format: payload.format } : {}),
    ...(aliases !== undefined ? { pathAliases: aliases } : {}),
    ...readBunTools(payload),
    ...readProjectConfig(payload)
  }
}

/**
 * Formatter and type checker of a payload, one tool per job. Throws `COMMAND_INPUT_INVALID` for an
 * unknown tool, for a bun tool in a project whose package manager is not bun, or for the oxlint
 * type check in a project that does not lint with oxlint.
 */
function readBunTools(payload: Readonly<Record<string, unknown>>): Partial<IProjectScaffoldInput> {
  const { formatter, typeChecker } = payload
  if (formatter !== undefined && formatter !== 'oxfmt' && formatter !== 'bun')
    throw inputIssue('formatter', OrgText.formatterInvalid)
  if (
    typeChecker !== undefined &&
    typeChecker !== 'tsc' &&
    typeChecker !== 'bun' &&
    typeChecker !== 'oxlint'
  )
    throw inputIssue('typeChecker', OrgText.typeCheckerInvalid)
  if (typeChecker === 'oxlint' && payload.lint === false)
    throw inputIssue('typeChecker', OrgText.oxlintCheckNeedsLint)
  if (payload.packageManager !== 'bun' && (formatter === 'bun' || typeChecker === 'bun'))
    throw inputIssue(formatter === 'bun' ? 'formatter' : 'typeChecker', OrgText.bunToolsNeedBun)
  return {
    ...(formatter !== undefined ? { formatter } : {}),
    ...(typeChecker !== undefined ? { typeChecker } : {})
  }
}

/**
 * Package registries and git settings of a payload. Throws `COMMAND_INPUT_INVALID` when either is
 * not what `.npmrc` or `.gitconfig` can safely hold.
 */
function readProjectConfig(
  payload: Readonly<Record<string, unknown>>
): Partial<IProjectScaffoldInput> {
  /** Read registries, when given. */
  const registries =
    payload.registries !== undefined ? readRegistries(payload.registries) : undefined
  if (payload.registries !== undefined && registries === undefined)
    throw inputIssue('registries', OrgText.registriesInvalid)
  /** Read git settings, when given. */
  const gitConfig = payload.gitConfig !== undefined ? readGitSettings(payload.gitConfig) : undefined
  if (payload.gitConfig !== undefined && gitConfig === undefined)
    throw inputIssue('gitConfig', OrgText.gitConfigInvalid)
  return {
    ...(registries !== undefined ? { registries } : {}),
    ...(gitConfig !== undefined ? { gitConfig } : {})
  }
}

/** Whether `value` maps non-empty patterns to targets inside the project (`./…`). */
function isPathAliasMap(value: unknown): value is Readonly<Record<string, string>> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false
  for (const [pattern, target] of Object.entries(value)) {
    if (pattern.trim() === '' || typeof target !== 'string') return false
    if (!target.startsWith('./') || target.split('/').includes('..')) return false
  }
  return true
}

/** Root toolchain of a monorepo workspace, in the scaffold's own terms. */
export type IMonorepoToolchain = Pick<
  IProjectScaffoldInput,
  | 'packageManager'
  | 'lint'
  | 'format'
  | 'formatter'
  | 'typeChecker'
  | 'pathAliases'
  | 'registries'
  | 'gitConfig'
>

/** Monorepo settings stored on a workspace: its packages' npm scope, repository and toolchain. */
export type IWorkspaceMonorepo = {
  readonly scope: string
  readonly repository?: string
  readonly toolchain: IMonorepoToolchain
}

/** Npm scope (without `@`) every package name of a monorepo workspace starts with. */
const NPM_SCOPE_PATTERN = /^[a-z0-9~][a-z0-9._~-]*$/

/**
 * Settings the monorepo root owns. A package scaffold that sets one is refused, so a package never
 * drifts from its root. Fixed list of ten scaffold keys.
 */
const ROOT_OWNED_KEYS = [
  'packageScope',
  'packageManager',
  'lint',
  'format',
  'formatter',
  'typeChecker',
  'pathAliases',
  'registries',
  'gitConfig',
  'repository'
] as const

/**
 * Checked monorepo settings of `org.createWorkspace`. Throws `COMMAND_INPUT_INVALID` for a scope
 * npm refuses, npm as the package manager, repeated alias patterns, or a toolchain a project
 * scaffold would refuse.
 */
export function readMonorepo(input: IWorkspaceMonorepoInput): IWorkspaceMonorepo {
  /** Scope without its `@`. */
  const scope = input.scope.trim().replace(/^@+/, '')
  if (!NPM_SCOPE_PATTERN.test(scope))
    throw inputIssue('monorepo.scope', OrgText.monorepoScopeInvalid)
  if (input.packageManager === 'npm')
    throw inputIssue('monorepo.packageManager', OrgText.monorepoManagerInvalid)
  /** Repository address, when given. */
  const repository = input.repository?.trim()
  return {
    scope,
    ...(repository ? { repository } : {}),
    toolchain: readToolchain({
      packageManager: input.packageManager,
      lint: input.lint,
      format: input.format,
      formatter: input.formatter,
      typeChecker: input.typeChecker,
      pathAliases: aliasMapOf(input.pathAliases),
      registries: input.registries,
      gitConfig: input.gitConfig
    })
  }
}

/** Pattern-to-target map of alias rows; throws `COMMAND_INPUT_INVALID` on a repeated pattern. */
function aliasMapOf(
  rows: IWorkspaceMonorepoInput['pathAliases']
): Readonly<Record<string, string>> | undefined {
  if (rows === undefined) return undefined
  /** Aliases by pattern. */
  const out: Record<string, string> = {}
  for (const row of rows) {
    if (Object.hasOwn(out, row.pattern)) throw inputIssue('pathAliases', OrgText.pathAliasesInvalid)
    out[row.pattern] = row.target
  }
  return out
}

/** Throws `COMMAND_INPUT_INVALID` when a package scaffold sets a setting its monorepo root owns. */
export function rejectRootOwned(payload: Readonly<Record<string, unknown>>): void {
  for (const key of ROOT_OWNED_KEYS)
    if (payload[key] !== undefined) throw inputIssue(key, OrgText.monorepoOwned)
}

/** Monorepo settings of `workspace` in `tenant`, or undefined when it is not a monorepo root. */
export async function workspaceMonorepoOf(
  kv: ICatalogKv,
  tenant: string,
  workspace: string
): Promise<IWorkspaceMonorepo | undefined> {
  /** Stored record. */
  const record = await kv.json<{ readonly monorepo?: IWorkspaceMonorepo }>(
    StoreKey.tenant.workspace(tenant, workspace)
  )
  return record?.monorepo
}
