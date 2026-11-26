import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Recursively collects `.ts` and `.tsx` source file paths under `dir`. */
function collectSourceFiles(dir: string): string[] {
  if (!existsSync(dir)) return []
  /** Collected file paths. */
  const files: string[] = []
  /** Directory traversal stack. */
  const stack = [dir]
  while (stack.length > 0) {
    const cur = stack.pop()
    if (cur === undefined) continue
    for (const entry of readdirSync(cur, { withFileTypes: true })) {
      const full = join(cur, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) files.push(full)
    }
  }
  return files
}

describe('removed runtime interpreter and clean runtime dependencies', () => {
  it('contains no legacy render.tsx interpreter, host.dispatch, or EventBridge references in part-host and part-plugin-react', () => {
    /** Source roots checked for removed runtime interpreter artifacts. */
    const roots = [
      join(REPO_ROOT, 'packages/part-host/src'),
      join(REPO_ROOT, 'packages/part-plugin-react/src')
    ]
    expect(existsSync(join(REPO_ROOT, 'packages/part-plugin-react/src/render.tsx'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'packages/part-host/src/dispatch.ts'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'packages/part-host/src/blueprints.ts'))).toBe(false)
    expect(existsSync(join(REPO_ROOT, 'packages/part-host/src/host.ts'))).toBe(false)

    /** Forbidden legacy interpreter symbols and module references. */
    const forbidden = ['EventBridge', 'host.dispatch', 'render.tsx']
    for (const srcRoot of roots) {
      for (const file of collectSourceFiles(srcRoot)) {
        const text = readFileSync(file, 'utf8')
        for (const token of forbidden) {
          expect(text, `${file} must not reference ${token}`).not.toContain(token)
        }
      }
    }
  })

  it('keeps @migaia/part-runtime free of @migaia/part-host and @migaia/part-contract dependencies', () => {
    /** Parsed package.json of `@migaia/part-runtime`. */
    const pkg = JSON.parse(
      readFileSync(join(REPO_ROOT, 'packages/part-runtime/package.json'), 'utf8')
    ) as {
      readonly dependencies?: Readonly<Record<string, string>>
      readonly peerDependencies?: Readonly<Record<string, string>>
      readonly devDependencies?: Readonly<Record<string, string>>
    }
    /** All declared runtime/peer/dev dependency names on `part-runtime`. */
    const allDeps = new Set([
      ...Object.keys(pkg.dependencies ?? {}),
      ...Object.keys(pkg.peerDependencies ?? {}),
      ...Object.keys(pkg.devDependencies ?? {})
    ])
    expect(allDeps.has('@migaia/part-host')).toBe(false)
    expect(allDeps.has('@migaia/part-contract')).toBe(false)

    for (const file of collectSourceFiles(join(REPO_ROOT, 'packages/part-runtime/src'))) {
      const text = readFileSync(file, 'utf8')
      expect(text, `${file} must not import @migaia/part-host`).not.toMatch(
        /from\s+['"]@migaia\/part-host/
      )
      expect(text, `${file} must not import @migaia/part-contract`).not.toMatch(
        /from\s+['"]@migaia\/part-contract/
      )
    }
  })
})
