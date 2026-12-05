/**
 * A synchronous derive hook without params reads its result through one module-level shared result,
 * so every component that reads the derive (each row of a list template) shares one computation per
 * input change; a call with params still computes for its own params.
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

/** Generates a project with store `list` and derive `count`; returns the generated wiring source. */
async function generateWiring(): Promise<string> {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-shared-derive-'))
  tempDirs.push(root)
  putFile(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  putFile(
    root,
    'stores/list.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { items: [] as string[] }
export default defineStore({ initial: 'initial' })
`
  )
  putFile(
    root,
    'derives/count.ts',
    `import { defineDerive } from '@migaia/part-host'
export function compute(deps: { list: { items: string[] } }) { return { total: deps.list.items.length } }
export default defineDerive({ reads: ['list.items'], compute: 'compute' })
`
  )
  putFile(
    root,
    'parts/label/index.tsx',
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Label', props: { text: 'string' } })
export function Label() { return null }
`
  )
  putFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'l1', part: 'label', bind: { text: { derive: 'count', select: 'total' } } }
    })
  )
  /** Scanned project. */
  const project = await scanProject(root)
  /** Output directory receiving generated React modules. */
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev: false }, reactTarget)
  return readFileSync(join(outDir, 'wiring.ts'), 'utf8')
}

describe('shared derive emission', () => {
  it('reads a param-less derive through one module-level shared result', async () => {
    /** Generated wiring module. */
    const wiring = await generateWiring()
    expect(wiring).toContain('const sharedDerive_count = new SharedDeriveResult()')
    expect(wiring).toMatch(/params === undefined\s*\?\s*sharedDerive_count\.read\(\[/)
  })
})
