/**
 * Acceptance test verifying that legacy runtime registration paths (`implementations`,
 * `bindReactComponent`, `lazyPartsPlugin`, and runtime `chunks` loaders) have been removed from all
 * part library packages.
 */
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Workspace packages belonging to the part library layer checked for removed runtime registration. */
const PART_LIBRARY_PACKAGES: readonly string[] = [
  'part-plugin-shadcn',
  'part-layouts',
  'part-plugin-chart',
  'part-plugin-graphics',
  'part-plugin-hooks-ahooks',
  'part-plugin-devtools'
]

/** Forbidden legacy runtime registration identifiers (compile-time fixed pattern list). */
const FORBIDDEN_PATTERNS: readonly { readonly label: string; readonly regex: RegExp }[] = [
  { label: 'bindReactComponent', regex: /\bbindReactComponent\b/ },
  { label: 'lazyPartsPlugin', regex: /\blazyPartsPlugin\b/ },
  { label: 'implementations', regex: /\bimplementations\b/ },
  { label: 'chunks', regex: /\bchunks\b/ }
]

/** Recursively collects `.ts` and `.tsx` source files under `dir`. */
function collectTsFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir)) {
    /** Absolute path of current directory entry. */
    const full = join(dir, entry)
    if (statSync(full).isDirectory()) {
      collectTsFiles(full, out)
    } else if ((entry.endsWith('.ts') || entry.endsWith('.tsx')) && !entry.endsWith('.d.ts')) {
      out.push(full)
    }
  }
}

describe('removed runtime registration paths across part library packages', () => {
  it('contains zero references to bindReactComponent, lazyPartsPlugin, implementations, or chunks', () => {
    /** Monorepo `packages/` root directory. */
    const packagesRoot = resolve(import.meta.dirname, '../..')
    /** Accumulated violations as `<relativePath>: <symbol>`. */
    const violations: string[] = []
    /** Total source files audited across all six part library packages. */
    let auditedCount = 0

    for (const pkg of PART_LIBRARY_PACKAGES) {
      /** Source root of the current part library package. */
      const srcDir = join(packagesRoot, pkg, 'src')
      /** Collected `.ts`/`.tsx` files inside `srcDir`. */
      const files: string[] = []
      collectTsFiles(srcDir, files)
      auditedCount += files.length

      for (const file of files) {
        /** UTF-8 file contents. */
        const source = readFileSync(file, 'utf8')
        for (const pattern of FORBIDDEN_PATTERNS) {
          if (pattern.regex.test(source)) {
            violations.push(`${relative(packagesRoot, file)}: ${pattern.label}`)
          }
        }
      }

      /** Package manifest checked for removed legacy subpath exports. */
      const manifestPath = join(packagesRoot, pkg, 'package.json')
      const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
        readonly exports?: Readonly<Record<string, unknown>>
      }
      for (const subpath of Object.keys(manifest.exports ?? {})) {
        if (subpath.includes('chunks') || subpath.includes('implementations')) {
          violations.push(`${pkg}/package.json: export ${subpath}`)
        }
      }
    }

    expect(auditedCount).toBeGreaterThan(70)
    expect(violations).toEqual([])
  })
})
