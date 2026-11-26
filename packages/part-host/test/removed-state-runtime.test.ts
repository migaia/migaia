/** Static repository check verifying removed state/query runtime interpreter files stay absent. */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

/** Workspace root directory. */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Legacy state/query runtime filenames retired from `packages/part-host/src/`. */
const RETIRED_HOST_FILES = [
  'state.ts',
  'resources.ts',
  'host-resources.ts',
  'part-state.ts',
  'state-backend.ts',
  'external-store.ts',
  'state-patch.ts',
  'state-patch-core.ts',
  'query-engine.ts',
  'query-cache.ts',
  'builtin-engine.ts',
  'engine.ts'
] as const

/** Engine plugins that must remain codegen-only without runtime interpreter loops. */
const ENGINE_PLUGIN_PACKAGES = [
  'part-plugin-query-tanstack',
  'part-plugin-query-ahooks',
  'part-plugin-store-zustand',
  'part-plugin-store-jotai'
] as const

/** Collects all `.ts`/`.tsx` files under `dir` recursively. */
function collectTsFiles(dir: string, out: string[]): void {
  if (!existsSync(dir)) return
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name)
    if (entry.isDirectory()) collectTsFiles(full, out)
    else if (entry.name.endsWith('.ts') || entry.name.endsWith('.tsx')) out.push(full)
  }
}

describe('removed state and query runtime interpreter paths', () => {
  it('has no retired runtime interpreter files in packages/part-host/src', () => {
    const hostSrc = join(REPO_ROOT, 'packages/part-host/src')
    const present: string[] = []
    for (const file of RETIRED_HOST_FILES) {
      if (existsSync(join(hostSrc, file))) present.push(file)
    }
    expect(present).toEqual([])
  })

  it('keeps state/query engine plugins codegen-only without runtime interpreter imports', () => {
    const violations: string[] = []
    for (const pkg of ENGINE_PLUGIN_PACKAGES) {
      const srcDir = join(REPO_ROOT, 'packages', pkg, 'src')
      if (!existsSync(srcDir)) continue
      const files: string[] = []
      collectTsFiles(srcDir, files)
      for (const file of files) {
        const text = readFileSync(file, 'utf8')
        if (
          text.includes('state-backend') ||
          text.includes('host-resources') ||
          text.includes('builtin-engine') ||
          text.includes('createRuntimeInterpreter')
        ) {
          violations.push(file)
        }
      }
    }
    expect(violations).toEqual([])
  })
})
