/**
 * Compiles `@migaia/part-plugin-shadcn/theme.css` with Tailwind v4 for standalone `EditorServer`
 * delivery (`/app.css`), scanning `apps/part-editor/metadata` and `@migaia/part-plugin-shadcn/src`
 * in O(totalBytes) so the running editor renders with full 天枢 dark/light tokens and utilities.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, extname, join, resolve } from 'node:path'

/** Allowed source extensions scanned for Tailwind utility candidates. */
const SCAN_EXTENSIONS = new Set(['.ts', '.tsx', '.json', '.html'])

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

/** Collects candidate tokens from a directory tree iteratively in O(totalBytes). */
function collectCandidates(roots: readonly string[]): string[] {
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

/** Resolves a Tailwind `@import` stylesheet specifier relative to `base` or package exports. */
function resolveStylesheet(
  id: string,
  base: string,
  shadcnRequire: ReturnType<typeof createRequire>
): { readonly path: string; readonly base: string; readonly content: string } {
  /** Resolved absolute stylesheet path. */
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

/** Compiles `@migaia/part-plugin-shadcn/theme.css` plus utility classes from `extraRoots`. */
export async function compileEditorStylesheet(
  editorDir: string,
  extraRoots: readonly string[] = []
): Promise<string> {
  /** Require anchored at `apps/part-editor` to locate `@migaia/part-plugin-shadcn`. */
  const localRequire = createRequire(join(editorDir, 'package.json'))
  /** Package manifest path of `@migaia/part-plugin-shadcn`. */
  const shadcnPkgPath = localRequire.resolve('@migaia/part-plugin-shadcn/package.json')
  /** Root directory of `@migaia/part-plugin-shadcn`. */
  const shadcnRoot = dirname(shadcnPkgPath)
  /**
   * Root directory of `@migaia/part-plugin-studio` so migrated studio parts' Tailwind classes
   * compile.
   */
  const studioRoot = dirname(localRequire.resolve('@migaia/part-plugin-studio/package.json'))
  /** Require anchored at `@migaia/part-plugin-shadcn` where `tailwindcss` is a direct dependency. */
  const shadcnRequire = createRequire(shadcnPkgPath)
  /** Path to the canonical 天枢 + shadcn theme stylesheet. */
  const themeCssPath = join(shadcnRoot, 'src', 'theme.css')
  /** Raw theme stylesheet source. */
  const themeCss = readFileSync(themeCssPath, 'utf8')
  /** Tailwind v4 compiler module. */
  const tailwindMod = (await import(
    shadcnRequire.resolve('tailwindcss')
  )) as unknown as ITailwindCompileModule
  /** Compiled Tailwind stylesheet generator. */
  const compiler = await tailwindMod.compile(themeCss, {
    base: dirname(themeCssPath),
    loadStylesheet: async (id, base) => resolveStylesheet(id, base, shadcnRequire)
  })
  /**
   * All utility class candidates scanned from studio metadata, studio plugin, shadcn, and any extra
   * project roots.
   */
  const candidates = collectCandidates([
    join(editorDir, 'metadata'),
    join(studioRoot, 'src', 'parts'),
    join(shadcnRoot, 'src', 'ui'),
    join(shadcnRoot, 'src', 'parts'),
    join(shadcnRoot, 'src', 'tianshu'),
    ...extraRoots
  ])
  return compiler.build(candidates)
}
