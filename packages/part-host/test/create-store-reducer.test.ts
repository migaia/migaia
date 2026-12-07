/**
 * Creating a store whose config names a reducer writes a stub that exports that reducer, so the new
 * unit passes the project check (`MATERIAL_MISSING` is not reported) and a `dispatch` step can
 * target it right away.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, createUnit, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Empty project root. */
function emptyProject(): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'create-store-reducer-'))
  roots.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'shop' }))
  return root
}

describe('create store with a reducer', () => {
  it('exports the named reducer and passes the check', async () => {
    /** Project root. */
    const root = emptyProject()
    createUnit(root, {
      kind: 'store',
      id: 'cart',
      config: { reducer: 'reduce', actions: { add: ['qty'] } }
    })
    expect(readFileSync(join(root, 'stores/cart.ts'), 'utf8')).toContain('export function reduce(')
    /** Scanned project. */
    const project = await scanProject(root)
    /** Messages of graph problems and check findings. */
    const messages = [
      ...buildGraph(project).problems,
      ...checkProject(project).map((finding) => finding.message)
    ]
    expect(messages.filter((message) => message.includes('MATERIAL_MISSING'))).toEqual([])
  })
})
