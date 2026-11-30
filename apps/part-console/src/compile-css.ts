/**
 * Compiles `@migaia/part-plugin-shadcn/theme.css` with Tailwind v4 for `ConsoleServer`
 * (`/app.css`), scanning `apps/part-console/metadata`, `src/generated`, and
 * `@migaia/part-plugin-shadcn/src` so `shadcn:stack` and all Tianshu parts render with full
 * Tailwind utilities and design tokens.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join, resolve } from 'node:path'

/** Allowed source extensions scanned for Tailwind utility candidates. */
const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.json', '.html'])

/** Candidate token pattern matching Tailwind v4 utility classes. */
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

/** Collects candidate tokens from a directory tree iteratively in O(totalBytes). */
function collectCandidates(roots: readonly string[]): string[] {
  const tokens = new Set<string>()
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

/** Resolves a Tailwind `@import` stylesheet specifier relative to `base` or package exports. */
function resolveStylesheet(
  id: string,
  base: string,
  shadcnRequire: ReturnType<typeof createRequire>
): { readonly path: string; readonly base: string; readonly content: string } {
  let filePath: string
  if (id === 'tailwindcss') {
    filePath = shadcnRequire.resolve('tailwindcss/index.css')
  } else if (id === 'tw-animate-css') {
    const pkgPath = shadcnRequire.resolve('tw-animate-css/package.json')
    filePath = join(dirname(pkgPath), 'dist', 'tw-animate.css')
  } else if (id.startsWith('.')) {
    filePath = resolve(base, id)
  } else {
    filePath = shadcnRequire.resolve(id)
  }
  return {
    path: filePath,
    base: dirname(filePath),
    content: readFileSync(filePath, 'utf8')
  }
}

/** Cached compiled shadcn + Tailwind CSS per console directory. */
const cachedCssByDir = new Map<string, string>()

/** Compiles `@migaia/part-plugin-shadcn/theme.css` plus Tailwind v4 utilities for `consoleDir`. */
export async function compileConsoleStylesheet(
  consoleDir: string,
  bypassCache = false
): Promise<string> {
  if (!bypassCache) {
    const hit = cachedCssByDir.get(consoleDir)
    if (hit !== undefined) return hit
  }
  const localRequire = createRequire(join(consoleDir, 'package.json'))
  const shadcnPkgPath = localRequire.resolve('@migaia/part-plugin-shadcn/package.json')
  const shadcnRoot = dirname(shadcnPkgPath)
  const shadcnRequire = createRequire(shadcnPkgPath)
  const themeCssPath = join(shadcnRoot, 'src', 'theme.css')
  const themeCss = readFileSync(themeCssPath, 'utf8')
  const tailwindMod = (await import(
    shadcnRequire.resolve('tailwindcss')
  )) as unknown as ITailwindCompileModule
  const compiler = await tailwindMod.compile(themeCss, {
    base: dirname(themeCssPath),
    loadStylesheet: async (id, base) => resolveStylesheet(id, base, shadcnRequire)
  })
  const candidates = collectCandidates([
    join(consoleDir, 'metadata'),
    join(consoleDir, 'src', 'generated'),
    join(shadcnRoot, 'src', 'ui'),
    join(shadcnRoot, 'src', 'parts'),
    join(shadcnRoot, 'src', 'tianshu')
  ])
  const built = compiler.build(candidates)
  cachedCssByDir.set(consoleDir, built)
  return built
}
