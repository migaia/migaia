/**
 * A page `resource` step names `<resource>.<operation>`: a step with no operation, or with one the
 * resource does not declare, is reported with `RESOURCE_OP_UNKNOWN` (codegen would otherwise emit a
 * call that fails when the user presses the control); a declared operation is not reported.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, scanProject } from '../src/index.ts'

/** Temporary project roots removed after each test. */
const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

/** Project whose button calls resource step `reference` when pressed. */
function project(reference: string): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'resource-step-op-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'resources/orders.ts': `import { defineResource } from '@migaia/part-host'
export default defineResource({ operations: { list: 'listOrders' }, reads: ['list'] })
export async function listOrders() { return [] }
`,
    'parts/button/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Button', props: { label: 'string' }, events: ['press'] })
export function Button() { return null }
`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'save', part: 'button', on: { press: { steps: [{ resource: reference }] } } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Graph problems carrying `RESOURCE_OP_UNKNOWN`. */
async function opProblems(reference: string): Promise<string[]> {
  /** All graph problems. */
  const problems = buildGraph(await scanProject(project(reference))).problems
  /** Matching problems. */
  const out: string[] = []
  for (const problem of problems) if (problem.includes('RESOURCE_OP_UNKNOWN')) out.push(problem)
  return out
}

describe('resource step operation', () => {
  it('reports a step without an operation, naming the declared ones', async () => {
    /** Problems of the step. */
    const problems = await opProblems('orders')
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('list')
  })

  it('reports an operation the resource does not declare', async () => {
    expect(await opProblems('orders.remove')).toHaveLength(1)
  })

  it('accepts a declared operation', async () => {
    expect(await opProblems('orders.list')).toEqual([])
  })
})
