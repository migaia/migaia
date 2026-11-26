/**
 * Verifies all 30 fine-grained `shadcn:tianshu-*` parts are registered with valid `definePart`
 * metadata under `src/parts/` and that every `src/tianshu/*.tsx` module stays within the 150-line
 * granularity ceiling.
 */
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/** Package root of `@migaia/part-plugin-shadcn`. */
const PKG_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)))

/** Expected 30 fine-grained Tianshu part directory names under `src/parts/`. */
const EXPECTED_TIANSHU_PARTS = [
  'tianshu-app-shell',
  'tianshu-rail-tree',
  'tianshu-header-bar',
  'tianshu-page-head',
  'tianshu-stat-strip',
  'tianshu-project-card',
  'tianshu-activity-timeline',
  'tianshu-delivery-pipeline',
  'tianshu-map-panel',
  'tianshu-auth-split',
  'tianshu-list-page',
  'tianshu-data-table',
  'tianshu-empty-state',
  'tianshu-table-skeleton',
  'tianshu-settings-section',
  'tianshu-form-footer',
  'tianshu-danger-zone',
  'tianshu-dialog',
  'tianshu-form-field',
  'tianshu-alert',
  'tianshu-preset-cards',
  'tianshu-toast-stack',
  'tianshu-tenant-menu',
  'tianshu-avatar-menu',
  'tianshu-editor-bar',
  'tianshu-editor-layout',
  'tianshu-inspector-section',
  'tianshu-event-chain',
  'tianshu-project-tabs',
  'tianshu-segmented-control'
] as const

/** Counts non-blank, non-comment code lines in a TypeScript/TSX file. */
function countCodeLines(source: string): number {
  let count = 0
  for (const raw of source.split('\n')) {
    const line = raw.trim()
    if (line === '' || line.startsWith('//') || line.startsWith('/*') || line.startsWith('*')) {
      continue
    }
    count += 1
  }
  return count
}

describe('@migaia/part-plugin-shadcn fine-grained Tianshu parts', () => {
  it('registers all 30 tianshu-* definePart wrappers under src/parts/', () => {
    for (const partDir of EXPECTED_TIANSHU_PARTS) {
      const entry = join(PKG_ROOT, 'src', 'parts', partDir, 'index.tsx')
      expect(existsSync(entry)).toBe(true)
      const src = readFileSync(entry, 'utf8')
      expect(src).toContain('export default definePart(')
      expect(countCodeLines(src)).toBeLessThanOrEqual(60)
    }
  })

  it('keeps every src/tianshu/*.tsx component module within the 150-line granularity ceiling', () => {
    const tianshuDir = join(PKG_ROOT, 'src', 'tianshu')
    for (const name of readdirSync(tianshuDir)) {
      if (!name.endsWith('.tsx')) continue
      const src = readFileSync(join(tianshuDir, name), 'utf8')
      expect(countCodeLines(src), `${name} exceeded 150 code lines`).toBeLessThanOrEqual(150)
    }
  })
})
