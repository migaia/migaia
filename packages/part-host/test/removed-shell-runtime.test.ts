/** Static repository check verifying retired shell runtime patterns remain absent. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Collects all `.ts`/`.tsx` source files under `dir` recursively. */
function collectSourceFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectSourceFiles(full, out)
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full)
  }
}

describe('removed shell runtime paths', () => {
  it('has no runtime router store, part:error event source, or react-layer fallback interpreter', () => {
    const targets = [
      join(REPO_ROOT, 'packages/part-host/src'),
      join(REPO_ROOT, 'packages/part-plugin-react/src')
    ]
    const retiredFiles = [
      join(REPO_ROOT, 'packages/part-host/src/router-store.ts'),
      join(REPO_ROOT, 'packages/part-plugin-react/src/runtime/router-store.ts'),
      join(REPO_ROOT, 'packages/part-plugin-react/src/runtime/fallback-chain.ts')
    ]
    for (const file of retiredFiles) {
      expect(existsSync(file)).toBe(false)
    }

    const files: string[] = []
    for (const dir of targets) collectSourceFiles(dir, files)
    const hits: string[] = []
    for (const file of files) {
      const content = readFileSync(file, 'utf8')
      if (
        content.includes("'part:error'") ||
        content.includes('"part:error"') ||
        content.includes('runFallbackChain') ||
        content.includes('createRouteStore')
      ) {
        hits.push(file)
      }
    }
    expect(hits).toEqual([])
  })
})
