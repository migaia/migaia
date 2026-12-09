import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, HostErrorCode, isBinding, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const temps: string[] = []

afterEach(() => {
  for (const dir of temps.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a project whose `home` page binds the `box` title with `binding`. */
function writeProjectWithBinding(binding: Record<string, unknown>): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'part-binding-shape-'))
  temps.push(root)
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'))
  mkdirSync(join(root, 'stores'))
  mkdirSync(join(root, 'derives'))
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'bind' }))
  writeFileSync(
    join(root, 'stores', 'filters.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { status: 'all' }\n`
  )
  writeFileSync(
    join(root, 'derives', 'summary.ts'),
    `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['filters'], compute: 'computeSummary' })\nexport function computeSummary() { return { label: 'all' } }\n`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { title: 'string' }, events: [] })\nexport function Box() { return null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'home.json'),
    JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'b', part: 'box', bind: { title: binding } }
    })
  )
  return root
}

/** Graph problems mentioning the binding-shape code for a project bound with `binding`. */
async function bindingProblems(binding: Record<string, unknown>): Promise<readonly string[]> {
  /** Scanned project. */
  const project = await scanProject(writeProjectWithBinding(binding))
  return buildGraph(project).problems.filter((p) => p.includes(HostErrorCode.BINDING_INVALID))
}

describe('store and derive binding shape', () => {
  it('reports a store binding without select as a coded problem naming the prop', async () => {
    /** Problems for the legacy `field` spelling. */
    const problems = await bindingProblems({ store: 'filters', field: 'status' })
    expect(problems).toHaveLength(2)
    expect(problems.every((p) => p.includes('"title"'))).toBe(true)
    expect(problems.some((p) => p.includes('"field"'))).toBe(true)
    expect(problems.some((p) => p.includes('without a select path'))).toBe(true)
  })

  it('reports an unknown key on a derive binding instead of ignoring it', async () => {
    /** Problems for a derive binding carrying the legacy `field` key. */
    const problems = await bindingProblems({ derive: 'summary', field: 'label' })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('"field"')
  })

  it('accepts the current store and derive binding shapes', async () => {
    expect(await bindingProblems({ store: 'filters', select: 'status' })).toEqual([])
    expect(await bindingProblems({ derive: 'summary', select: 'label' })).toEqual([])
  })
})

describe('derive param bindings in the graph', () => {
  it('checks the shape of a binding passed as a derive param and names the param', async () => {
    /** Problems for a derive whose `total` param is a store binding without a select path. */
    const problems = await bindingProblems({
      derive: 'summary',
      params: { total: { store: 'filters' }, unit: 'rows' }
    })
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('"title.total"')
    expect(problems[0]).toContain('without a select path')
  })

  it('records a reads edge from the node to the store a derive param binds', async () => {
    /** Scanned project whose derive param reads `filters.status`. */
    const project = await scanProject(
      writeProjectWithBinding({
        derive: 'summary',
        params: { status: { store: 'filters', select: 'status' }, unit: 'rows' }
      })
    )
    /** Built graph of that project. */
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    /** Reads edges leaving the bound node. */
    const reads = graph.edges.filter((e) => e.from === 'node:home/b' && e.type === 'reads')
    expect(reads.map((e) => e.to).sort()).toEqual(['derive:summary', 'store:filters'])
    expect(reads.find((e) => e.to === 'store:filters')?.label).toBe('title.status')
  })
})

describe('objects that only look like bindings', () => {
  it('reads an object as a binding only when its source key holds a string', () => {
    expect(isBinding({ store: 'ui', select: 'x' })).toBe(true)
    expect(isBinding({ derive: 'view', select: 'rows' })).toBe(true)
    expect(isBinding({ $item: true })).toBe(true)
    // Step arguments carrying a nested binding under a source key are plain objects, read value by value.
    for (const key of ['store', 'derive', 'context', 'resource', 'hook']) {
      expect(isBinding({ op: 'add', [key]: { derive: 'view', select: 'first' } })).toBe(false)
    }
  })
})
