/**
 * Project path aliases: the single owner of reading `compilerOptions.paths` from a project's own
 * `tsconfig.json` and mapping an import specifier through them. The scanner reads the aliases once
 * per project load (`IProject.aliases`); every place that resolves a project import (unit import
 * rule, graph, unit types, escape leaves, integrations, eject, dev server and production build)
 * maps specifiers through `resolveProjectAlias`, so they all agree on which file an alias names.
 *
 * Supported subset of TypeScript's rule: patterns are exact (`"@lib"`) or end in one `*` (`"@/*"`);
 * only the first target of each entry is used; targets resolve against `compilerOptions.baseUrl`
 * (default: the tsconfig folder); among wildcard patterns the longest matching prefix wins. Other
 * pattern shapes are ignored. `extends` is not followed.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createHostError, HostErrorCode } from './error-code.ts'
import { hostErrorText } from './text.ts'
import type { IViteAliasEntry } from './vite/resolve.ts'

/** File name of the project TypeScript config the aliases are read from. */
export const PROJECT_TSCONFIG_FILE = 'tsconfig.json'

/** Wildcard character of a `paths` pattern or target. */
const WILDCARD = '*'

/** One wildcard alias: `<prefix>*` maps to `<targetPrefix><match><targetSuffix>`. */
type IWildcardAlias = {
  /** Pattern as written in `paths` (`@/*`). */
  readonly pattern: string
  /** Pattern text before the trailing `*`. */
  readonly prefix: string
  /** Absolute target text before its `*`. */
  readonly targetPrefix: string
  /** Target text after its `*` (empty when the target ends in `*`). */
  readonly targetSuffix: string
}

/**
 * Aliases of one project, read once per scan. Plain data (no methods), so it travels with
 * `IProject` wherever the project object goes.
 */
export type IProjectAliases = {
  /** Exact patterns mapped to absolute target paths. */
  readonly exact: ReadonlyMap<string, string>
  /** Wildcard patterns, longest prefix first (the order they are tried in). */
  readonly wildcards: readonly IWildcardAlias[]
}

/** One alias as a pattern and its absolute target (`*` kept where the match goes). */
export type IProjectAliasEntry = {
  /** Pattern as written in `paths`. */
  readonly pattern: string
  /** Absolute target; a wildcard target keeps its `*`. */
  readonly target: string
}

/** Aliases of a project without a tsconfig or without `paths`. */
export const NO_PROJECT_ALIASES: IProjectAliases = { exact: new Map(), wildcards: [] }

/** `compilerOptions` fields the alias reader uses. */
type ITsconfigCompilerOptions = {
  readonly baseUrl?: unknown
  readonly paths?: unknown
}

/** Parses the tsconfig text at `file`; throws `PROJECT_TSCONFIG_INVALID` on invalid JSON. */
function parseTsconfig(file: string): { readonly compilerOptions?: ITsconfigCompilerOptions } {
  /** File text. */
  const text = readFileSync(file, 'utf8')
  try {
    return JSON.parse(text) as { readonly compilerOptions?: ITsconfigCompilerOptions }
  } catch (error) {
    throw createHostError(
      HostErrorCode.PROJECT_TSCONFIG_INVALID,
      hostErrorText.projectTsconfigInvalid(file),
      error
    )
  }
}

/** First string target of a `paths` entry, or undefined when it has none. */
function firstTarget(targets: unknown): string | undefined {
  if (!Array.isArray(targets)) return undefined
  /** First target. */
  const first: unknown = targets[0]
  return typeof first === 'string' ? first : undefined
}

/** Counts `*` in `text`. */
function wildcardCount(text: string): number {
  return text.split(WILDCARD).length - 1
}

/**
 * Builds the wildcard alias for `pattern` (ending in its only `*`) and `target` (one `*`), or
 * undefined when the target has no single `*`.
 */
function wildcardAlias(
  pattern: string,
  target: string,
  baseDir: string
): IWildcardAlias | undefined {
  if (wildcardCount(target) !== 1) return undefined
  // `resolve` keeps `*` as a plain character, so splitting after it keeps the separator that
  // `./*` implies (`/abs/project/` + match), which slicing before resolving would lose.
  /** Absolute target with its `*`. */
  const absolute = resolve(baseDir, target)
  /** Position of the `*` in the absolute target. */
  const star = absolute.indexOf(WILDCARD)
  return {
    pattern,
    prefix: pattern.slice(0, -1),
    targetPrefix: absolute.slice(0, star),
    targetSuffix: absolute.slice(star + 1)
  }
}

/**
 * Orders wildcard aliases longest prefix first by bucketing on prefix length: linear in the number
 * of aliases plus the longest prefix, no comparison sort.
 */
function longestPrefixFirst(wildcards: readonly IWildcardAlias[]): IWildcardAlias[] {
  /** Aliases grouped by prefix length. */
  const buckets: IWildcardAlias[][] = []
  for (const alias of wildcards) {
    /** Bucket of this prefix length. */
    const bucket = buckets[alias.prefix.length] ?? []
    bucket.push(alias)
    buckets[alias.prefix.length] = bucket
  }
  /** Ordered aliases. */
  const ordered: IWildcardAlias[] = []
  for (let length = buckets.length - 1; length >= 0; length -= 1)
    for (const alias of buckets[length] ?? []) ordered.push(alias)
  return ordered
}

/**
 * Reads the aliases of the project at `projectDir` from its `tsconfig.json`. A missing file or one
 * without `compilerOptions.paths` gives `NO_PROJECT_ALIASES`; invalid JSON throws
 * `PROJECT_TSCONFIG_INVALID` with the parse error on `cause`. Unsupported patterns (a `*` that is
 * not the last character, or more than one) and entries without a string target are skipped.
 */
export function readProjectAliases(projectDir: string): IProjectAliases {
  /** Tsconfig path. */
  const file = join(projectDir, PROJECT_TSCONFIG_FILE)
  if (!existsSync(file)) return NO_PROJECT_ALIASES
  /** Compiler options. */
  const options = parseTsconfig(file).compilerOptions
  /** Declared paths. */
  const paths = options?.paths
  if (paths === null || typeof paths !== 'object') return NO_PROJECT_ALIASES
  /** Folder targets resolve against. */
  const baseDir =
    typeof options?.baseUrl === 'string' ? resolve(projectDir, options.baseUrl) : projectDir
  /** Exact aliases. */
  const exact = new Map<string, string>()
  /** Wildcard aliases in declaration order. */
  const wildcards: IWildcardAlias[] = []
  for (const [pattern, targets] of Object.entries(paths as Readonly<Record<string, unknown>>)) {
    /** First target of the entry. */
    const target = firstTarget(targets)
    if (target === undefined) continue
    /** Wildcards in the pattern. */
    const stars = wildcardCount(pattern)
    if (stars === 0) {
      exact.set(pattern, resolve(baseDir, target))
    } else if (stars === 1 && pattern.endsWith(WILDCARD)) {
      /** Wildcard alias of the entry. */
      const alias = wildcardAlias(pattern, target, baseDir)
      if (alias !== undefined) wildcards.push(alias)
    }
  }
  return { exact, wildcards: longestPrefixFirst(wildcards) }
}

/**
 * Absolute path `specifier` names through `aliases`, or undefined when no alias matches (relative
 * and package specifiers, or no aliases). The path is not checked on disk and may lack its
 * extension, exactly as the specifier was written; callers resolve it like a relative import.
 */
export function resolveProjectAlias(
  aliases: IProjectAliases | undefined,
  specifier: string
): string | undefined {
  if (aliases === undefined || specifier.startsWith('.') || specifier.startsWith('/'))
    return undefined
  /** Exact target. */
  const exact = aliases.exact.get(specifier)
  if (exact !== undefined) return exact
  for (const alias of aliases.wildcards) {
    if (!specifier.startsWith(alias.prefix)) continue
    return resolve(
      `${alias.targetPrefix}${specifier.slice(alias.prefix.length)}${alias.targetSuffix}`
    )
  }
  return undefined
}

/** Every alias as pattern and absolute target, in match order: exact first, then wildcards. */
export function projectAliasEntries(
  aliases: IProjectAliases | undefined
): readonly IProjectAliasEntry[] {
  if (aliases === undefined) return []
  /** Entries in match order. */
  const entries: IProjectAliasEntry[] = []
  for (const [pattern, target] of aliases.exact) entries.push({ pattern, target })
  for (const alias of aliases.wildcards)
    entries.push({
      pattern: alias.pattern,
      target: `${alias.targetPrefix}${WILDCARD}${alias.targetSuffix}`
    })
  return entries
}

/** `text` with every regular-expression metacharacter escaped. */
export function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&')
}

/**
 * Vite `resolve.alias` entries for `aliases`, in match order, so `vite build` and the dev server
 * map each aliased specifier to the same file as `resolveProjectAlias`.
 */
export function projectViteAliases(aliases: IProjectAliases | undefined): IViteAliasEntry[] {
  /** Vite entries. */
  const entries: IViteAliasEntry[] = []
  if (aliases === undefined) return entries
  for (const [pattern, target] of aliases.exact)
    entries.push({ find: new RegExp(`^${escapeRegExp(pattern)}$`), replacement: target })
  for (const alias of aliases.wildcards)
    entries.push({
      find: new RegExp(`^${escapeRegExp(alias.prefix)}(.*)$`),
      replacement: `${alias.targetPrefix}$1${alias.targetSuffix}`
    })
  return entries
}
