/**
 * Grid layout emission (Addendum 39 §2b, reviewer-owned; do not edit): the node `layout` layer of
 * any node becomes static utility classes (grid container, cell placement, flex), narrow screens
 * get a one-column variant with reset placements, breakpoint cells get their variant classes, and
 * dev output addresses every node of a layout tree as `node:layout:<id>/<nodeId>`. Parts are local
 * fixtures: emission is generic over the layer, never tied to part ids.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, generate, scanProject } from '@migaia/part-host'
import { reactTarget } from '../src/index.ts'

/** Temporary roots removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Writes a project-relative file. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, dirname(rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Project with a grid layout (one region has a tablet override) used by a flex page root. */
function createProject(): string {
  const root = mkdtempSync(join(tmpdir(), 'tianshu-grid-emit-'))
  tempDirs.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  for (const [id, component] of [
    ['grid-box', 'GridBox'],
    ['panel', 'Panel']
  ] as const) {
    put(
      root,
      `parts/${id}/index.tsx`,
      `import { definePart } from '@migaia/part-host'
export default definePart({ component: '${component}', props: {}, events: [], container: true })
export function ${component}(props: any) { return props.children ?? null }
`
    )
  }
  put(
    root,
    'layouts/ops-board.ts',
    `import { defineLayout } from '@migaia/part-host'
export default defineLayout({
  title: { zh: '运营看板', en: 'Ops board' },
  slots: { content: { required: true }, side: {} },
  root: {
    id: 'ops-grid',
    part: 'grid-box',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-main',
        part: 'panel',
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        responsive: { tablet: { layout: { colStart: 1, colSpan: 6 } } },
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-side',
        part: 'panel',
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'side' }]
      }
    ]
  }
})
`
  )
  put(
    root,
    'pages/orders.json',
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      layout: 'ops-board',
      root: {
        id: 'orders-body',
        part: 'panel',
        layout: { display: 'flex', direction: 'column', gap: '2' }
      }
    })
  )
  return root
}

/** Generates the project and returns the Orders page source. */
async function emitOrders(dev: boolean): Promise<string> {
  const root = createProject()
  const project = await scanProject(root)
  const outDir = join(root, '.generated')
  generate(project, buildGraph(project), { outDir, dev }, reactTarget)
  return readFileSync(join(outDir, 'pages', 'orders.tsx'), 'utf8')
}

describe('grid layout emission', () => {
  it('emits the container and cell placement as static classes', async () => {
    const source = await emitOrders(false)
    for (const cls of ['grid', 'grid-cols-12', 'auto-rows-[80px]', 'gap-4'])
      expect(source, cls).toContain(cls)
    for (const cls of [
      'col-start-1',
      'col-span-8',
      'row-start-1',
      'row-span-4',
      'col-start-9',
      'col-span-4'
    ])
      expect(source.split(/[\s"'`]+/), cls).toContain(cls)
    expect(source).not.toMatch(/grid(?:Column|Row)(?:Start|End)?\s*:/)
    expect(source).not.toMatch(/gridTemplate(?:Columns|Rows)\s*:/)
  })

  it('stacks the regions in one column on narrow screens and emits breakpoint cells', async () => {
    const tokens = (await emitOrders(false)).split(/[\s"'`]+/)
    expect(tokens.some((t) => /^[\w-]+:grid-cols-1$/.test(t))).toBe(true)
    expect(tokens.some((t) => /^[\w-]+:col-(?:start-auto|span-full)$/.test(t))).toBe(true)
    // The tablet override of ops-main: a breakpoint variant of col-span-6.
    expect(tokens.some((t) => /^[\w-]+:col-span-6$/.test(t))).toBe(true)
  })

  it('emits a flex layout layer on a page node as classes', async () => {
    const tokens = (await emitOrders(false)).split(/[\s"'`]+/)
    for (const cls of ['flex', 'flex-col', 'gap-2']) expect(tokens, cls).toContain(cls)
  })

  it('addresses every dev node of the layout tree and the page by canonical address', async () => {
    const source = await emitOrders(true)
    for (const address of [
      'node:layout:ops-board/ops-grid',
      'node:layout:ops-board/ops-main',
      'node:layout:ops-board/ops-side',
      'node:orders/orders-body'
    ])
      expect(source, address).toContain(`data-address="${address}"`)
    // Prod output carries no dev addressing.
    expect(await emitOrders(false)).not.toContain('data-address=')
  })
})
