import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { buildGraph, queryStore, scanProject } from '@migaia/part-host'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { CanvasHighlightModel, queryGraphPanel, StudioGraphPanel } from '../src/runtime-entry.ts'

/** Temporary project directories cleaned up after each test case. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Creates a minimal real project with an `orders` store, derive, effect, and two reader nodes. */
function createOrdersGraphFixture(): string {
  /** Temporary fixture root. */
  const root = mkdtempSync(join(tmpdir(), 'studio-graph-panel-'))
  tempDirs.push(root)
  mkdirSync(join(root, 'stores'), { recursive: true })
  mkdirSync(join(root, 'derives'), { recursive: true })
  mkdirSync(join(root, 'effects'), { recursive: true })
  mkdirSync(join(root, 'parts', 'box'), { recursive: true })
  mkdirSync(join(root, 'pages'), { recursive: true })

  writeFileSync(join(root, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'orders' }))
  writeFileSync(
    join(root, 'stores', 'orders.ts'),
    `import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initial' })\nexport const initial = { rows: [], query: '' }\n`
  )
  writeFileSync(
    join(root, 'derives', 'filtered-orders.ts'),
    `import { defineDerive } from '@migaia/part-host'\nexport default defineDerive({ reads: ['orders'], compute: 'compute' })\nexport function compute(s: { orders: { rows: unknown[] } }) { return s.orders.rows }\n`
  )
  writeFileSync(
    join(root, 'effects', 'clear-filter.ts'),
    `import { defineEffect } from '@migaia/part-host'\nexport default defineEffect({ run: 'clearFilter', reads: [], writes: ['orders'], resources: [] })\nexport function clearFilter() {}\n`
  )
  writeFileSync(
    join(root, 'parts', 'box', 'index.tsx'),
    `import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Box', props: { value: 'any', rows: 'any' }, events: ['onClick'], container: true })\nexport function Box() { return null }\n`
  )
  writeFileSync(
    join(root, 'pages', 'orders.json'),
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      root: {
        id: 'orders-root',
        part: 'box',
        children: [
          {
            id: 'search-input',
            part: 'box',
            bind: { value: { store: 'orders', select: 'query' } },
            on: { onClick: 'clear-filter' }
          },
          {
            id: 'orders-table',
            part: 'box',
            bind: { rows: { derive: 'filtered-orders' } }
          }
        ]
      }
    })
  )
  return root
}

describe('Studio relationship graph panel and canvas highlight synchronization', () => {
  it('matches host queryStore output and highlights the selected reader on the canvas', async () => {
    /** Temporary orders fixture directory. */
    const root = createOrdersGraphFixture()
    /** Real scanned project and built relationship graph from `@migaia/part-host`. */
    const project = await scanProject(root)
    const graph = buildGraph(project)

    /** Direct host query baseline for `orders`. */
    const hostResult = queryStore(graph, 'orders')
    /** Studio graph panel query result for `orders`. */
    const panelResult = queryGraphPanel(graph, 'store', 'orders')

    expect(panelResult.raw).toEqual(hostResult)
    /** Extracted clickable reader node ids (both direct and indirect via derive). */
    const targetIds = panelResult.highlightTargets.map((t) => t.nodeId)
    expect(targetIds).toContain('search-input')
    expect(targetIds).toContain('orders-table')

    /** Canvas highlight tracker populated with rendered layout boxes. */
    const highlight = new CanvasHighlightModel()
    highlight.setLayouts([
      { id: 'search-input', part: 'box', rect: { left: 16, top: 16, width: 240, height: 36 } },
      { id: 'orders-table', part: 'box', rect: { left: 16, top: 72, width: 800, height: 420 } }
    ])

    /** Clicking the `orders-table` reader selects and highlights it on the canvas. */
    const clicked = panelResult.highlightTargets.find((t) => t.nodeId === 'orders-table')
    expect(clicked).toBeDefined()
    const snap = highlight.select(clicked!.nodeId)
    expect(snap.selected?.id).toBe('orders-table')
    expect(snap.selected?.label).toBe('orders-table · box')

    /** Rendered graph panel markup reflecting the active highlighted reader. */
    const html = renderToStaticMarkup(
      <StudioGraphPanel result={panelResult} activeNodeId={snap.selected?.id} />
    )
    expect(html).toContain('data-graph-panel="store"')
    expect(html).toContain('data-graph-target="orders"')
    expect(html).toContain('data-graph-node-id="orders-table"')
    expect(html).toContain('data-active="true"')
  })
})
