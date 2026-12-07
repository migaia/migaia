/**
 * Contexts a layout provides reach the page content placed in its slots: a context set on a layout
 * node above a slot is in scope for the page root (primary slot) and for `layoutSlots` content, so
 * binding it is not reported. A provider beside the slot, not above it, gives the slot nothing.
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

/** Message part of the check problem for an unprovided context binding. */
const UNPROVIDED = 'but no ancestor provides it'

/** Project whose layout `shell` has root `layoutRoot`; the page binds context `session`. */
function project(layoutRoot: unknown): string {
  /** Project root. */
  const root = mkdtempSync(join(tmpdir(), 'layout-context-'))
  roots.push(root)
  /** Files by relative path. */
  const files: Record<string, string> = {
    'part.project.json': JSON.stringify({ org: 'acme', project: 'shop' }),
    'stores/app-session.ts': `import { defineStore } from '@migaia/part-host'
export default defineStore({ initial: 'initial' })
export const initial = { user: 'Ann' }
`,
    'contexts/session.ts': `import { defineContext } from '@migaia/part-host'
export default defineContext({ fields: { user: { store: 'app-session', select: 'user' } } })
`,
    'parts/box/index.tsx': `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Box', props: { label: 'string' }, events: [], container: true })
export function Box(props: any) { return props.children ?? null }
`,
    'layouts/shell.ts': `import { defineLayout } from '@migaia/part-host'
export default defineLayout({ slots: ['content', 'aside'], root: ${JSON.stringify(layoutRoot)} })
`,
    'pages/home.json': JSON.stringify({
      id: 'home',
      route: '/',
      layout: 'shell',
      layoutSlots: {
        aside: { id: 'aside', part: 'box', bind: { label: { context: 'session', field: 'user' } } }
      },
      root: { id: 'main', part: 'box', bind: { label: { context: 'session', field: 'user' } } }
    })
  }
  for (const [rel, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), text)
  }
  return root
}

/** Check problems about unprovided contexts. */
async function unprovided(root: string): Promise<string[]> {
  /** Problems of the scanned project. */
  const problems = buildGraph(await scanProject(root)).problems
  /** Matching problems. */
  const out: string[] = []
  for (const problem of problems) if (problem.includes(UNPROVIDED)) out.push(problem)
  return out
}

describe('contexts provided by a layout', () => {
  it('reach the page root and the filled slots', async () => {
    /** Layout root providing the context above both slots. */
    const root = project({
      id: 'frame',
      part: 'box',
      context: 'session',
      children: [{ slot: 'content' }, { id: 'side', part: 'box', children: [{ slot: 'aside' }] }]
    })
    expect(await unprovided(root)).toEqual([])
  })

  it('do not reach a slot beside the providing node', async () => {
    /** Layout providing the context only on a node next to the slots. */
    const root = project({
      id: 'frame',
      part: 'box',
      children: [
        { id: 'badge', part: 'box', context: 'session' },
        { slot: 'content' },
        { slot: 'aside' }
      ]
    })
    expect(await unprovided(root)).toHaveLength(2)
  })
})
