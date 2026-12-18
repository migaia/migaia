/**
 * Repeatable rows of the new-project wizard (path aliases, package registries, git settings) and
 * the toolchain part of the scaffold payload built from them. The rows live in the `ui` store as
 * lists of records keyed by `key`, so metadata adds, edits and removes them with store patches.
 */
import { defineHelper } from '@migaia/part-host'

/** One path-alias row: tsconfig pattern and the folder it points to. */
export type IAliasRow = { readonly key: string; readonly pattern: string; readonly target: string }

/** One registry row: npm scope (blank for the default registry), address, token variable name. */
export type IRegistryRow = {
  readonly key: string
  readonly scope: string
  readonly url: string
  readonly tokenEnv: string
}

/** One git-setting row: `section.name` key and its value. */
export type IGitRow = { readonly key: string; readonly name: string; readonly value: string }

/** Alias rows the wizard opens with: one empty row, so the first alias needs no extra click. */
export const INITIAL_ALIAS_ROWS: readonly IAliasRow[] = [{ key: 'r1', pattern: '', target: '' }]

/** Package manager whose own formatter and type checker the wizard offers. */
const BUN = 'bun'

/** Target an alias gets when its row leaves the target blank. */
const DEFAULT_ALIAS_TARGET = './*'

/** Records of a `ui` list field; anything else reads as an empty list. */
export function rowsOf<T>(raw: unknown): readonly T[] {
  return Array.isArray(raw) ? (raw as readonly T[]) : []
}

/** Trimmed text of a row field. */
function text(value: unknown): string {
  return typeof value === 'string' ? value.trim() : ''
}

/**
 * Key for the next added row, unique across all three lists: `r` and one more than the largest
 * number used so far.
 */
export function nextRowKey(ui: Readonly<Record<string, unknown>>): string {
  /** Largest row number seen. */
  let max = 0
  for (const field of ['wizardAliases', 'wizardRegistries', 'wizardGitConfig']) {
    for (const row of rowsOf<{ readonly key?: unknown }>(ui[field])) {
      const n = Number(String(row.key ?? '').slice(1))
      if (Number.isInteger(n) && n > max) max = n
    }
  }
  return `r${max + 1}`
}

/**
 * Toolchain part of the `project.applyScaffold` payload from the submitted form `values` and the
 * `ui` rows: package manager, one linter, formatter and type checker, and the filled alias,
 * registry and git rows (blank rows are left out).
 */
export function toolchainPayload(
  values: Readonly<Record<string, unknown>>,
  ui: Readonly<Record<string, unknown>>
): Record<string, unknown> {
  /** Chosen package manager. */
  const manager = text(values.newProjectPackageManager) || 'pnpm'
  /** One tool per job, kept only where it fits the package manager and linter. */
  const tools = toolChoices(values, manager === BUN)
  const aliases = aliasMap(rowsOf<IAliasRow>(ui.wizardAliases))
  const registries = rowsOf<IRegistryRow>(ui.wizardRegistries)
    .filter((row) => text(row.url) !== '')
    .map((row) => ({
      ...(text(row.scope) !== '' ? { scope: text(row.scope) } : {}),
      url: text(row.url),
      ...(text(row.tokenEnv) !== '' ? { tokenEnv: text(row.tokenEnv) } : {})
    }))
  const gitConfig = rowsOf<IGitRow>(ui.wizardGitConfig)
    .filter((row) => text(row.name) !== '')
    .map((row) => ({ key: text(row.name), value: text(row.value) }))
  return {
    packageManager: manager,
    ...tools,
    ...(Object.keys(aliases).length > 0 ? { pathAliases: aliases } : {}),
    ...(registries.length > 0 ? { registries } : {}),
    ...(gitConfig.length > 0 ? { gitConfig } : {})
  }
}

/**
 * Linter, formatter and type checker of the submitted form. A bun tool picked before the package
 * manager moved away from bun falls back to oxfmt or tsc; oxlint's type check falls back to tsc
 * when nothing lints. `formatter` is left out when the project does not format.
 */
function toolChoices(values: Readonly<Record<string, unknown>>, bun: boolean) {
  /** Whether oxlint lints. */
  const lint = text(values.newProjectLinter) !== 'none'
  /** Picked formatter, `oxfmt` by default. */
  const picked = text(values.newProjectFormatter) || 'oxfmt'
  /** Formatter the project gets. */
  const formatter = picked === 'bun' && !bun ? 'oxfmt' : picked
  /** Picked type checker, `tsc` by default. */
  const checker = text(values.newProjectTypeChecker) || 'tsc'
  /** Type checker the project gets. */
  const typeChecker =
    (checker === 'bun' && !bun) || (checker === 'oxlint' && !lint) ? 'tsc' : checker
  return {
    lint,
    format: formatter !== 'none',
    ...(formatter !== 'none' ? { formatter } : {}),
    typeChecker
  }
}

/** Pattern-to-target map of the alias rows that name a pattern; a blank target is `./*`. */
function aliasMap(rows: readonly IAliasRow[]): Record<string, string> {
  /** Aliases by pattern. */
  const out: Record<string, string> = {}
  for (const row of rows) {
    const pattern = text(row.pattern)
    if (pattern !== '') out[pattern] = text(row.target) || DEFAULT_ALIAS_TARGET
  }
  return out
}

export default defineHelper({})
