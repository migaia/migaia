/**
 * Canonical Tailwind v4 CSS compiler (`@migaia/part-host`): single CSS pipeline shared by
 * `buildProdStaticApp`, `apps/part-console`, and `apps/part-editor` so no app maintains a private
 * Tailwind compiler copy.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { basename, dirname, extname, join, resolve } from 'node:path'
import { Scanner } from '@tailwindcss/oxide'
import { createHostError, HostErrorCode } from './error-code.ts'
import { expandNodeLayerClassTokens } from './node-styles.ts'
import type { INodeResponsiveSpec, INodeStateSpec, NodeStateName } from './scan-types.ts'
import { hostErrorText } from './text.ts'

/** Allowed source extensions inspected by the class-coverage verifier. */
const COVERAGE_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.tsx', '.json'])

/** Pattern matching static `className` attribute/property string literals in TS/TSX sources. */
const CLASSNAME_LITERAL_RE = /\bclassName\s*[:=]\s*(?:\{\s*)?(['"])([^'"\n]+)\1/g

/** Source entry passed to `@tailwindcss/oxide`'s `Scanner`. */
type IOxideScannerSource = {
  readonly base: string
  readonly pattern: string
  readonly negated: boolean
}

/** Minimal structural shape of a compiled Tailwind v4 utility builder. */
type ITailwindCompiler = {
  readonly build: (candidates: readonly string[]) => string
}

/** Minimal structural shape of Tailwind v4's `compile` module API. */
type ITailwindCompileModule = {
  readonly compile: (
    css: string,
    options: {
      readonly base: string
      readonly loadStylesheet: (
        id: string,
        base: string
      ) => Promise<{ readonly path: string; readonly base: string; readonly content: string }>
    }
  ) => Promise<ITailwindCompiler>
}

/** Options controlling `compileProjectTailwindCss`. */
export type ICompileTailwindOptions = {
  /** Directories scanned for Tailwind v4 utility class candidates. */
  readonly roots: readonly string[]
  /**
   * Optional base CSS source (e.g. `@migaia/part-plugin-shadcn/src/theme.css` contents). When
   * omitted, defaults to `@import "tailwindcss";`.
   */
  readonly baseCss?: string
  /** Optional base directory for resolving relative `@import` rules inside `baseCss`. */
  readonly baseDir?: string
  /** Optional directory or `package.json` path used to resolve `tailwindcss` and CSS packages. */
  readonly resolveFrom?: string
  /** Optional raw CSS appended after the compiled Tailwind output. */
  readonly appendCss?: string
  /**
   * Optional subset of directories whose `className` tokens must be covered by compiled CSS rules.
   * Defaults to `options.roots`. Pass `[]` to skip coverage verification.
   */
  readonly verifyRoots?: readonly string[]
}

/** Result returned by `verifyTailwindClassCoverage`. */
export type ITailwindCoverageResult = {
  /** Total distinct `className` tokens inspected. */
  readonly checked: number
  /** Class tokens that had no matching CSS rule in the compiled stylesheet. */
  readonly missing: readonly string[]
}

/** Tries `req.resolve(specifier)` across a prioritized list of Node require functions. */
function resolveFromAny(
  specifier: string,
  resolvers: readonly ReturnType<typeof createRequire>[]
): string {
  /** Last resolution error, rethrown if every resolver fails. */
  let lastError: unknown
  for (const req of resolvers) {
    try {
      return req.resolve(specifier)
    } catch (err) {
      lastError = err
    }
  }
  throw lastError
}

/** Builds a prioritized list of Node `require` resolvers for locating Tailwind and CSS packages. */
function buildCssResolvers(resolveFrom: string | undefined): ReturnType<typeof createRequire>[] {
  /** Ordered resolvers: caller anchor (when supplied) -> `@migaia/part-host`. */
  const resolvers: ReturnType<typeof createRequire>[] = []
  if (resolveFrom !== undefined) {
    /** Normalized `package.json` anchor path for caller-supplied resolution root. */
    const anchor = resolveFrom.endsWith('package.json')
      ? resolveFrom
      : join(resolveFrom, 'package.json')
    resolvers.push(createRequire(anchor))
  }
  resolvers.push(createRequire(import.meta.url))
  return resolvers
}

/** Converts root directory or file paths into `@tailwindcss/oxide` scanner source entries. */
function buildScannerSources(roots: readonly string[]): IOxideScannerSource[] {
  /** Deduplicated absolute scanner source descriptors. */
  const sources: IOxideScannerSource[] = []
  /** Seen normalized source keys to prevent duplicate scans. */
  const seen = new Set<string>()
  for (const rawRoot of roots) {
    const abs = resolve(rawRoot)
    if (!existsSync(abs)) continue
    const st = statSync(abs)
    const entry: IOxideScannerSource = st.isDirectory()
      ? { base: abs, pattern: '**/*', negated: false }
      : { base: dirname(abs), pattern: basename(abs), negated: false }
    const key = `${entry.base}\0${entry.pattern}`
    if (seen.has(key)) continue
    seen.add(key)
    sources.push(entry)
  }
  return sources
}

/**
 * Collects deduplicated Tailwind v4 utility class candidates from `roots` using Tailwind's official
 * `@tailwindcss/oxide` `Scanner`, augmented with variant-prefixed tokens expanded from JSON
 * `responsive` and `states` layers.
 */
export function collectTailwindCandidates(roots: readonly string[]): string[] {
  /** Scanner source descriptors for existing roots. */
  const sources = buildScannerSources(roots)
  if (sources.length === 0) return []
  try {
    /** Official Tailwind candidate scanner instance. */
    const scanner = new Scanner({ sources })
    /** Base scanned candidate list. */
    const scanned = scanner.scan()
    /** Deduplicated candidate set including responsive/state variant tokens from page JSON. */
    const combined = new Set<string>(scanned)
    for (const token of extractClassNameTokens(roots)) {
      combined.add(token)
    }
    return [...combined]
  } catch (err) {
    throw createHostError(
      HostErrorCode.TAILWIND_SCAN_FAILED,
      hostErrorText.tailwindScanFailed(roots),
      err
    )
  }
}

/** Escapes a class name to match the CSS class selector emitted by Tailwind v4. */
export function escapeCssClassSelector(className: string): string {
  /** Escaped class body with non-identifier characters backslash-escaped. */
  let out = ''
  for (let i = 0; i < className.length; i += 1) {
    const ch = className[i] ?? ''
    if (i === 0 && ch >= '0' && ch <= '9') {
      out += `\\3${ch} `
    } else if (
      (ch >= 'a' && ch <= 'z') ||
      (ch >= 'A' && ch <= 'Z') ||
      (ch >= '0' && ch <= '9') ||
      ch === '_' ||
      ch === '-'
    ) {
      out += ch
    } else {
      out += `\\${ch}`
    }
  }
  return `.${out}`
}

/** Splits a whitespace-delimited `className` string and adds each non-empty token to `out`. */
function addClassTokens(raw: string, out: Set<string>): void {
  for (const token of raw.split(/\s+/)) {
    if (token.length > 0) out.add(token)
  }
}

/** Extracts `className` string tokens from a parsed JSON tree iteratively. */
function collectJsonClassTokens(parsed: unknown, out: Set<string>): void {
  /** Iterative traversal stack over JSON objects and arrays. */
  const stack: unknown[] = [parsed]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === null || typeof cur !== 'object') continue
    if (Array.isArray(cur)) {
      for (const item of cur) {
        if (item !== null && typeof item === 'object') stack.push(item)
      }
      continue
    }
    const record = cur as Record<string, unknown>
    if (typeof record.className === 'string') {
      addClassTokens(record.className, out)
    }
    if (
      (record.responsive !== undefined &&
        record.responsive !== null &&
        typeof record.responsive === 'object' &&
        !Array.isArray(record.responsive)) ||
      (record.states !== undefined &&
        record.states !== null &&
        typeof record.states === 'object' &&
        !Array.isArray(record.states))
    ) {
      for (const token of expandNodeLayerClassTokens({
        responsive: record.responsive as Readonly<Record<string, INodeResponsiveSpec>> | undefined,
        states: record.states as
          | Partial<Readonly<Record<NodeStateName, INodeStateSpec>>>
          | undefined
      })) {
        out.add(token)
      }
    }
    for (const val of Object.values(record)) {
      if (val !== null && typeof val === 'object') stack.push(val)
    }
  }
}

/** Extracts static `className` tokens from metadata and generated source files under `roots`. */
export function extractClassNameTokens(roots: readonly string[]): string[] {
  /** Deduplicated `className` tokens found across all inspected files. */
  const tokens = new Set<string>()
  /** Iterative directory stack. */
  const stack: string[] = [...roots]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === undefined || !existsSync(cur)) continue
    const st = statSync(cur)
    if (st.isDirectory()) {
      for (const entry of readdirSync(cur, { withFileTypes: true })) {
        if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') {
          continue
        }
        const fullPath = join(cur, entry.name)
        if (entry.isDirectory()) {
          stack.push(fullPath)
        } else if (COVERAGE_EXTENSIONS.has(extname(entry.name))) {
          stack.push(fullPath)
        }
      }
      continue
    }
    const ext = extname(cur)
    if (!COVERAGE_EXTENSIONS.has(ext)) continue
    const source = readFileSync(cur, 'utf8')
    if (ext === '.json') {
      try {
        collectJsonClassTokens(JSON.parse(source), tokens)
      } catch (err) {
        throw createHostError(
          HostErrorCode.PARSE_FAILED,
          hostErrorText.parseFailed(cur, err instanceof Error ? err.message : String(err)),
          err
        )
      }
      continue
    }
    CLASSNAME_LITERAL_RE.lastIndex = 0
    for (const found of source.matchAll(CLASSNAME_LITERAL_RE)) {
      const value = found[2]
      if (value !== undefined) addClassTokens(value, tokens)
    }
  }
  return [...tokens]
}

/**
 * Verifies that every Tailwind utility, variant, or arbitrary-value `className` token found under
 * `roots` has a generated CSS rule in `compiledCss`.
 */
export function verifyTailwindClassCoverage(
  roots: readonly string[],
  compiledCss: string,
  compiler?: ITailwindCompiler
): ITailwindCoverageResult {
  /** All static `className` tokens declared in metadata and generated files. */
  const tokens = extractClassNameTokens(roots)
  /** Candidate tokens absent from `compiledCss`. */
  const absent: string[] = []
  /** Definite missing tokens (arbitrary-value or variant classes with no CSS rule). */
  const missing: string[] = []
  for (const token of tokens) {
    const selector = escapeCssClassSelector(token)
    if (compiledCss.includes(selector)) continue
    if (token.includes('[') || token.includes(':')) {
      missing.push(token)
    } else {
      absent.push(token)
    }
  }
  if (compiler !== undefined && absent.length > 0) {
    /** Probe CSS built solely from absent plain tokens to detect dropped Tailwind utilities. */
    const probeCss = compiler.build(absent)
    for (const token of absent) {
      if (probeCss.includes(escapeCssClassSelector(token))) {
        missing.push(token)
      }
    }
  }
  return { checked: tokens.length, missing }
}

/**
 * Resolves `tw-animate-css` CSS entry even when its `exports` map only exposes the `style`
 * condition.
 */
function resolveTwAnimateCss(
  base: string,
  resolvers: readonly ReturnType<typeof createRequire>[]
): string {
  /** Candidate starting directories for walking upward to `node_modules/tw-animate-css`. */
  const searchStarts = [base, resolve(import.meta.dirname, '../../..')]
  for (const start of searchStarts) {
    let cur = resolve(start)
    for (let depth = 0; depth < 8; depth += 1) {
      const direct = join(cur, 'node_modules', 'tw-animate-css', 'dist', 'tw-animate.css')
      if (existsSync(direct)) return direct
      const parent = dirname(cur)
      if (parent === cur) break
      cur = parent
    }
  }
  /** Fallback path resolved from `tw-animate-css/package.json`. */
  const pkgPath = resolveFromAny('tw-animate-css/package.json', resolvers)
  return join(dirname(pkgPath), 'dist', 'tw-animate.css')
}

/** Resolves a Tailwind `@import` stylesheet specifier relative to `base` or package exports. */
function resolveStylesheet(
  id: string,
  base: string,
  resolvers: readonly ReturnType<typeof createRequire>[]
): { readonly path: string; readonly base: string; readonly content: string } {
  /** Resolved absolute stylesheet path. */
  let filePath: string
  if (id === 'tailwindcss') {
    filePath = resolveFromAny('tailwindcss/index.css', resolvers)
  } else if (id === 'tw-animate-css') {
    filePath = resolveTwAnimateCss(base, resolvers)
  } else if (id.startsWith('.')) {
    filePath = resolve(base, id)
  } else {
    filePath = resolveFromAny(id, resolvers)
  }
  return {
    path: filePath,
    base: dirname(filePath),
    content: readFileSync(filePath, 'utf8')
  }
}

/**
 * Compiles Tailwind v4 CSS for a Tianshu project or app by scanning `options.roots` with
 * `@tailwindcss/oxide`'s `Scanner`, building utility rules against `options.baseCss`, and verifying
 * that every declared Tailwind class token is covered by a generated CSS rule.
 */
export async function compileProjectTailwindCss(options: ICompileTailwindOptions): Promise<string> {
  /** Prioritized package resolvers for `tailwindcss` and `@import` targets. */
  const resolvers = buildCssResolvers(options.resolveFrom)
  /** Resolved Tailwind v4 compiler module entry path. */
  const tailwindPath = resolveFromAny('tailwindcss', resolvers)
  /** Loaded Tailwind v4 compiler module. */
  const tailwindMod = (await import(tailwindPath)) as unknown as ITailwindCompileModule
  /** Input stylesheet source compiled by Tailwind v4. */
  const baseCss = options.baseCss ?? '@import "tailwindcss";\n'
  /** Base directory for relative `@import` resolution. */
  const baseDir = options.baseDir ?? options.resolveFrom ?? process.cwd()
  /** Compiled Tailwind utility builder. */
  const compiler = await tailwindMod.compile(baseCss, {
    base: baseDir,
    loadStylesheet: async (id, base) => resolveStylesheet(id, base, resolvers)
  })
  /** Candidate utility tokens collected via `@tailwindcss/oxide` `Scanner`. */
  const candidates = collectTailwindCandidates(options.roots)
  /** Built Tailwind CSS string. */
  const built = compiler.build(candidates)
  /** Directories checked for uncovered `className` tokens. */
  const coverageRoots = options.verifyRoots ?? options.roots
  if (coverageRoots.length > 0) {
    /** Full CSS output used to verify class rule coverage. */
    const combined =
      options.appendCss !== undefined && options.appendCss.length > 0
        ? `${built}\n${options.appendCss}`
        : built
    /** Class coverage check result across `coverageRoots`. */
    const coverage = verifyTailwindClassCoverage(coverageRoots, combined, compiler)
    if (coverage.missing.length > 0) {
      throw createHostError(
        HostErrorCode.METADATA_PROBLEMS,
        hostErrorText.tailwindCoverageMissing(coverage.missing)
      )
    }
    return combined
  }
  if (options.appendCss !== undefined && options.appendCss.length > 0) {
    return `${built}\n${options.appendCss}`
  }
  return built
}
