/**
 * A node's `stores` layer provides one instance of each scoped store (`page`, `section`) to its
 * subtree. An app-scoped store already has its one shared instance, so naming it on the layer emits
 * no provider and no import of scoped-store exports the wiring does not have.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temporary project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes UTF-8 `text` at project-relative `relPath`, creating parent directories. */
function putFile(root: string, relPath: string, text: string): void {
  /** Absolute file path inside `root`. */
  const fullPath = join(root, relPath)
  mkdirSync(dirname(fullPath), { recursive: true })
  writeFileSync(fullPath, text, 'utf8')
}

/** Source of a store with `scope`, or the default app scope when undefined. */
function storeSource(scope?: string): string {
  /** Scope declaration text. */
  const scopeText = scope === undefined ? '' : `, scope: '${scope}'`
  return `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0 }
export default defineStore({ initial: 'initial'${scopeText} })
`
}

/** Generates a page whose root names `cart` (app) and `draft` (section) on its stores layer. */
async function generateLayeredPage(): Promise<{ page: string; wiring: string }> {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-store-layer-'))
  tempDirs.push(root)
  putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  putFile(root, 'stores/cart.ts', storeSource())
  putFile(root, 'stores/draft.ts', storeSource('section'))
  putFile(
    root,
    'parts/box/index.tsx',
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Box', container: true, props: {}, events: [] })
export function Box() { return null }
`
  )
  putFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'r', part: 'box', stores: ['cart', 'draft'], children: [] }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output directory receiving generated React modules. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev: true }, reactTarget)
  return {
    page: readFileSync(join(outDir, 'pages', 'home.tsx'), 'utf8'),
    wiring: readFileSync(join(outDir, 'wiring.ts'), 'utf8')
  }
}

describe('stores layer scopes', () => {
  it('provides the section store and leaves the app store to its shared instance', async () => {
    const { page, wiring } = await generateLayeredPage()
    expect(page).toContain('StoreContext_draft')
    expect(wiring).toContain('export const StoreContext_draft')
    expect(page).not.toContain('StoreContext_cart')
    expect(page).not.toContain('createStore_cart')
  })
})
