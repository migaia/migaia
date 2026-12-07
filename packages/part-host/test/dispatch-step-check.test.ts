/**
 * A page `dispatch` step sends an action to a store's reducer. The runtime throws when the store
 * has no reducer, or when the store declares its `actions` and the type is not one of them, which
 * the user would only meet on pressing the control. The graph reports both with
 * `STORE_ACTION_UNKNOWN` and accepts a declared action.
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

/** Project whose button dispatches `{ store, type }` when pressed. */
function project(store: string, type: string): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'dispatch-step-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'stores/cart.ts': `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0 }
export function reduce(state: typeof initial) { return state }
export default defineStore({ initial: 'initial', reducer: 'reduce', actions: { add: ['qty'] } })
`,
    'stores/plain.ts': `import { defineStore } from '@migaia/part-host'
export const initial = { count: 0 }
export default defineStore({ initial: 'initial' })
`,
    'parts/button/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Button', props: { label: 'string' }, events: ['press'] })
export function Button() { return null }
`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      root: { id: 'add', part: 'button', on: { press: { steps: [{ dispatch: { store, type } }] } } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Graph problems carrying `STORE_ACTION_UNKNOWN`. */
async function actionProblems(store: string, type: string): Promise<string[]> {
  /** All graph problems. */
  const problems = buildGraph(await scanProject(project(store, type))).problems
  /** Matching problems. */
  const out: string[] = []
  for (const problem of problems) if (problem.includes('STORE_ACTION_UNKNOWN')) out.push(problem)
  return out
}

describe('dispatch step', () => {
  it('reports a store without a reducer', async () => {
    expect(await actionProblems('plain', 'add')).toHaveLength(1)
  })

  it('reports an action the store does not declare, naming the declared ones', async () => {
    /** Problems of the step. */
    const problems = await actionProblems('cart', 'remove')
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('add')
  })

  it('reports a step without an action type in words, naming the declared ones', async () => {
    /** Problems of a step that names the store only. */
    const problems = await actionProblems('cart', undefined as unknown as string)
    expect(problems).toHaveLength(1)
    expect(problems[0]).toContain('add')
    expect(problems[0]).not.toContain('undefined')
    expect((await actionProblems('plain', undefined as unknown as string))[0]).not.toContain(
      'undefined'
    )
  })

  it('accepts a declared action', async () => {
    expect(await actionProblems('cart', 'add')).toEqual([])
  })
})
