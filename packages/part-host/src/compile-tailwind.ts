/**
 * Canonical Tailwind v4 CSS compiler (`@migaia/part-host`): single CSS pipeline shared by
 * `buildProdStaticApp`, `apps/part-console`, and `apps/part-editor` so no app maintains a private
 * Tailwind compiler copy.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join, resolve } from 'node:path'

/** Allowed source extensions scanned for Tailwind v4 utility class candidates. */
const SCAN_EXTENSIONS: ReadonlySet<string> = new Set(['.ts', '.tsx', '.json', '.html'])

/**
 * Candidate token pattern matching Tailwind v4 utility classes (including `[&_...]` child
 * selectors).
 */
const TOKEN_PATTERN = /[A-Za-z0-9_:/.[\]()%&!-]+/g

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
  ) => Promise<{ readonly build: (candidates: readonly string[]) => string }>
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
}

/** Collects deduplicated candidate tokens from directory trees iteratively in O(totalBytes). */
export function collectTailwindCandidates(roots: readonly string[]): string[] {
  /** Deduplicated candidate tokens passed to Tailwind `compiler.build`. */
  const tokens = new Set<string>()
  /** Iterative directory stack (no recursive closures). */
  const stack: string[] = [...roots]
  while (stack.length > 0) {
    const dir = stack.pop()
    if (dir === undefined || !existsSync(dir)) continue
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name.startsWith('.')) {
        continue
      }
      const fullPath = join(dir, entry.name)
      if (entry.isDirectory()) {
        stack.push(fullPath)
        continue
      }
      if (!SCAN_EXTENSIONS.has(extname(entry.name))) continue
      const content = readFileSync(fullPath, 'utf8')
      const matches = content.match(TOKEN_PATTERN)
      if (matches === null) continue
      for (const token of matches) tokens.add(token)
    }
  }
  return [...tokens]
}

/** Tries `req.resolve(specifier)` across a prioritized list of Node require functions. */
function resolveFromAny(
  specifier: string,
  resolvers: readonly ReturnType<typeof createRequire>[]
): string {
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
  /** Ordered resolvers: caller anchor -> host package -> shadcn plugin (if present). */
  const resolvers: ReturnType<typeof createRequire>[] = []
  if (resolveFrom !== undefined) {
    const anchor = resolveFrom.endsWith('package.json')
      ? resolveFrom
      : join(resolveFrom, 'package.json')
    resolvers.push(createRequire(anchor))
  }
  const hostRequire = createRequire(import.meta.url)
  resolvers.push(hostRequire)
  const initialCount = resolvers.length
  let addedShadcn = false
  for (let i = 0; i < initialCount; i += 1) {
    const req = resolvers[i]
    if (req === undefined) continue
    try {
      const shadcnPkg = req.resolve('@migaia/part-plugin-shadcn/package.json')
      resolvers.push(createRequire(shadcnPkg))
      addedShadcn = true
      break
    } catch {
      // Optional peer package.
    }
  }
  if (!addedShadcn) {
    const workspaceShadcnPkg = resolve(import.meta.dirname, '../../part-plugin-shadcn/package.json')
    if (existsSync(workspaceShadcnPkg)) {
      resolvers.push(createRequire(workspaceShadcnPkg))
    }
  }
  return resolvers
}

/**
 * Resolves `tw-animate-css` CSS entry even when its `exports` map only exposes the `style`
 * condition.
 */
function resolveTwAnimateCss(
  base: string,
  resolvers: readonly ReturnType<typeof createRequire>[]
): string {
  for (const specifier of ['tw-animate-css', 'tw-animate-css/dist/tw-animate.css']) {
    try {
      return resolveFromAny(specifier, resolvers)
    } catch {
      // Try filesystem node_modules lookup for `style`-only export maps.
    }
  }
  const searchStarts = [
    base,
    resolve(import.meta.dirname, '../../part-plugin-shadcn'),
    resolve(import.meta.dirname, '../../..')
  ]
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
 * Compiles Tailwind v4 CSS for a Tianshu project or app by scanning `options.roots` in
 * O(totalBytes) and building utility rules against `options.baseCss` (or `@import
 * "tailwindcss";`).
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
  /** Candidate utility tokens collected from all configured roots. */
  const candidates = collectTailwindCandidates(options.roots)
  /** Built Tailwind CSS string. */
  const built = compiler.build(candidates)
  if (options.appendCss !== undefined && options.appendCss.length > 0) {
    return `${built}\n${options.appendCss}`
  }
  return built
}
