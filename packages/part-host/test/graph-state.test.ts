/** Acceptance tests for state/resource graph queries and derive undeclared-store checks. */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, queryResource, queryStore, scanProject } from '../src/index.ts'

/** Temporary project directories created during tests for cleanup. */
const tempDirs: string[] = []

/** Creates a temp directory and registers it for cleanup. */
function makeTempDir(prefix: string): string {
  const dir = mkdtempSync(join(tmpdir(), prefix))
  tempDirs.push(dir)
  return dir
}

/** Writes a UTF-8 file, creating parent directories as needed. */
function writeProjectFile(root: string, rel: string, content: string): void {
  const full = join(root, rel)
  mkdirSync(join(full, '..'), { recursive: true })
  writeFileSync(full, content, 'utf8')
}

/**
 * Builds a minimal project exercising dispatch, patch, resource command, invalidate, form, and
 * derive.
 */
function seedStateGraphProject(root: string, includeUndeclaredDeriveRead: boolean): void {
  writeProjectFile(
    root,
    'part.project.json',
    JSON.stringify({ org: 'demo', project: 'graph-state' })
  )
  writeProjectFile(
    root,
    'stores/cart.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0, draft: { title: '' } }
export function reducer(s: typeof initial, a: { type: string }) {
  return a.type === 'inc' ? { ...s, count: s.count + 1 } : s
}
export default defineStore({ initial: 'initial', reducer: 'reducer', actions: { inc: [] } })
`
  )
  writeProjectFile(
    root,
    'stores/secret.ts',
    `import { defineStore } from '@migaia/part-host'
export const initial = { token: 'x' }
export default defineStore({ initial: 'initial' })
`
  )
  writeProjectFile(
    root,
    'resources/products.ts',
    `import { defineResource } from '@migaia/part-host'
export async function list() { return [] }
export async function remove() { return true }
export default defineResource({
  operations: { list: 'list', remove: 'remove' },
  reads: ['list'],
  tags: { list: ['products'] }
})
`
  )
  writeProjectFile(
    root,
    'models/order.ts',
    `import { defineModel } from '@migaia/part-host'
export default defineModel({
  fields: { title: { type: 'string', required: true } }
})
`
  )
  const deriveSource = includeUndeclaredDeriveRead
    ? `import { defineDerive } from '@migaia/part-host'
export function compute(deps: { cart: { count: number }; secret: { token: string } }) {
  return deps.cart.count + deps.secret.token.length
}
export default defineDerive({ reads: ['cart.count'], compute: 'compute' })
`
    : `import { defineDerive } from '@migaia/part-host'
export function compute(deps: { cart: { count: number } }) {
  return deps.cart.count * 2
}
export default defineDerive({ reads: ['cart.count'], compute: 'compute' })
`
  writeProjectFile(root, 'derives/summary.ts', deriveSource)
  writeProjectFile(
    root,
    'parts/box.tsx',
    `import { definePart } from '@migaia/part-host'
export function Box() { return null }
export default definePart({ component: 'Box', container: true, props: {}, events: ['click'] })
`
  )
  writeProjectFile(
    root,
    'pages/home.json',
    JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'root',
        part: 'box',
        form: {
          model: 'order',
          values: { store: 'cart', select: 'draft' }
        },
        on: {
          click: {
            steps: [
              { dispatch: { store: 'cart', type: 'inc' } },
              { patch: { store: 'cart', ops: [{ op: 'set', path: 'count', value: 1 }] } },
              { resource: 'products.remove' },
              { invalidate: ['products'] }
            ]
          }
        }
      }
    })
  )
}

describe('state and resource relationship graph + derive checks', () => {
  afterEach(() => {
    for (const dir of tempDirs.splice(0)) {
      rmSync(dir, { recursive: true, force: true })
    }
  })

  it('tracks dispatch, patch, form bindings, resource commands, and invalidate in graph queries', async () => {
    const root = makeTempDir('part-graph-state-')
    seedStateGraphProject(root, false)

    const project = await scanProject(root)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])

    const storeView = queryStore(graph, 'cart')
    const writerLabels = storeView.writers.flatMap((w) => w.triggeredBy.map((e) => e.label ?? ''))
    expect(writerLabels.some((l) => l.includes('dispatch:inc'))).toBe(true)
    expect(writerLabels.some((l) => l.includes('patch'))).toBe(true)
    expect(storeView.readers.some((r) => r.label === 'form.values')).toBe(true)

    const resourceView = queryResource(graph, 'products')
    expect(resourceView).toBeDefined()
    const resCallEdges = graph.edges.filter(
      (e) => e.to === 'resource:products' && e.type === 'calls'
    )
    expect(resCallEdges.some((e) => e.label?.includes('products.remove'))).toBe(true)
    expect(resCallEdges.some((e) => e.label?.includes('invalidate:products'))).toBe(true)

    const findings = checkProject(project)
    const errors = findings.filter((f) => f.level === 'error')
    expect(errors).toEqual([])
  })

  it('reports an error when a derive reads a store not declared in reads', async () => {
    const root = makeTempDir('part-graph-derive-err-')
    seedStateGraphProject(root, true)

    const project = await scanProject(root)
    const findings = checkProject(project)
    const errors = findings.filter((f) => f.level === 'error')
    expect(
      errors.some((f) => f.path === 'derives/summary.ts' && f.message.includes('"secret"'))
    ).toBe(true)
  })
})
