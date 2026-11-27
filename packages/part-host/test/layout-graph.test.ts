import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, checkProject, scanProject } from '../src/index.ts'

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
  while (tempDirs.length > 0) {
    /** Temporary directory path being removed. */
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Creates a metadata project with a metadata-tree `defineLayout({ root })` and a page using it. */
function createLayoutGraphFixture(): string {
  /** Temporary project root. */
  const root = mkdtempSync(join(tmpdir(), 'tianshu-layout-graph-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'layouts'), { recursive: true })
  mkdirSync(join(root, 'parts', 'stage'), { recursive: true })
  mkdirSync(join(root, 'parts', 'backdrop'), { recursive: true })
  mkdirSync(join(root, 'parts', 'card'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'auth' }))
  writeFileSync(
    join(root, 'stores', 'ui.ts'),
    `import { defineStore } from '@migaia/part-host'
export default defineStore({ initial: 'initial' })
export const initial = { pointerX: 0, pointerY: 0 }
`
  )
  writeFileSync(
    join(root, 'parts', 'stage', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Stage', props: {}, events: ['pointerMove'], container: true })
export function Stage(props: any) { return props.children ?? null }
`
  )
  writeFileSync(
    join(root, 'parts', 'backdrop', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Backdrop', props: { pointerX: 'number', pointerY: 'number' }, events: [] })
export function Backdrop() { return null }
`
  )
  writeFileSync(
    join(root, 'parts', 'card', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'
export default definePart({ component: 'Card', props: { title: 'string' }, events: [] })
export function Card() { return null }
`
  )
  writeFileSync(
    join(root, 'layouts', 'auth-stage.ts'),
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  slots: ['content', 'footer'],
  root: {
    id: 'stage-root',
    part: 'stage',
    on: {
      pointerMove: {
        steps: [
          { set: { store: 'ui', select: 'pointerX' }, value: { $event: 'pointerX' } },
          { set: { store: 'ui', select: 'pointerY' }, value: { $event: 'pointerY' } }
        ]
      }
    },
    children: [
      {
        id: 'stage-bg',
        part: 'backdrop',
        bind: {
          pointerX: { store: 'ui', select: 'pointerX' },
          pointerY: { store: 'ui', select: 'pointerY' }
        }
      },
      { slot: 'content' },
      { slot: 'footer' }
    ]
  }
})
`
  )
  writeFileSync(
    join(root, 'pages', 'login.json'),
    JSON.stringify({
      id: 'login',
      route: '/login',
      layout: 'auth-stage',
      layoutSlots: {
        footer: { id: 'login-footer', part: 'card', props: { title: 'Terms' } }
      },
      root: {
        id: 'login-form',
        part: 'card',
        props: { title: 'Sign in' }
      }
    })
  )
  return root
}

describe('defineLayout graph navigation & validation', () => {
  it('emits uses-layout, layout slots, fills-slot, and internal metadata-tree edges', async () => {
    /** Temporary project fixture root. */
    const root = createLayoutGraphFixture()
    /** Scanned project metadata. */
    const project = await scanProject(root)
    /** Dependency and navigation graph built from scanned metadata. */
    const graph = buildGraph(project)

    expect(
      graph.edges.some(
        (e) => e.from === 'page:login' && e.type === 'uses-layout' && e.to === 'layout:auth-stage'
      )
    ).toBe(true)

    expect(graph.nodes.some((n) => n.key === 'slot:layout:auth-stage#content')).toBe(true)
    expect(graph.nodes.some((n) => n.key === 'slot:layout:auth-stage#footer')).toBe(true)

    expect(
      graph.edges.some(
        (e) =>
          e.from === 'page:login' &&
          e.type === 'fills-slot' &&
          e.to === 'slot:layout:auth-stage#footer'
      )
    ).toBe(true)
    expect(
      graph.edges.some(
        (e) =>
          e.from === 'node:login/login-footer' && e.type === 'instance-of' && e.to === 'part:card'
      )
    ).toBe(true)

    expect(
      graph.edges.some(
        (e) =>
          e.from === 'layout:auth-stage' &&
          e.type === 'contains' &&
          e.to === 'node:layout:auth-stage/stage-root'
      )
    ).toBe(true)
    expect(
      graph.edges.some(
        (e) =>
          e.from === 'node:layout:auth-stage/stage-root' &&
          e.type === 'writes' &&
          e.to === 'store:ui' &&
          e.label === 'pointerMove → pointerX'
      )
    ).toBe(true)
    expect(
      graph.edges.some(
        (e) =>
          e.from === 'node:layout:auth-stage/stage-bg' &&
          e.type === 'instance-of' &&
          e.to === 'part:backdrop'
      )
    ).toBe(true)
    expect(
      graph.edges.some(
        (e) =>
          e.from === 'node:layout:auth-stage/stage-bg' &&
          e.type === 'reads' &&
          e.to === 'store:ui' &&
          e.label === 'pointerX'
      )
    ).toBe(true)
  })

  it('flags missing page layouts in checkProject', async () => {
    /** Temporary project fixture root. */
    const root = createLayoutGraphFixture()
    writeFileSync(
      join(root, 'pages', 'broken.json'),
      JSON.stringify({
        id: 'broken',
        route: '/broken',
        layout: 'does-not-exist',
        root: { id: 'broken-root', part: 'card', props: { title: 'Oops' } }
      })
    )
    /** Scanned project containing the broken layout reference. */
    const project = await scanProject(root)
    /** Validation diagnostics for the project. */
    const diagnostics = checkProject(project)

    expect(
      diagnostics.some((d) => d.level === 'error' && d.message.includes('does-not-exist'))
    ).toBe(true)
  })
})
