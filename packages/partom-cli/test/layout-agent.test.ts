/**
 * Custom grid layouts through the agent surface (Addendum 39 §2b, reviewer-owned; do not edit): an
 * agent finds, reads, checks and edits a layout region on a local Demo copy with MCP tools only, by
 * canonical address `node:layout:<id>/<nodeId>`. The region parts come from the layout plugin
 * (`layout:grid`, `layout:card-region`, `layout:native-region`, `layout:scale-region`).
 */
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { executeMcpTool } from '../src/mcp.ts'

/** Repository root (this file lives in `packages/partom-cli/test`). */
const REPO_ROOT = resolve(import.meta.dirname, '../../..')

/** Canonical address of the scale region used throughout. */
const SIDE = 'node:layout:ops-board/ops-side'

/** Temporary roots removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** The ops board in the designed format. */
const LAYOUT = `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '运营看板', en: 'Ops board' },
  slots: { content: { required: true }, side: {}, log: {} },
  root: {
    id: 'ops-grid',
    part: 'layout:grid',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-main',
        part: 'layout:card-region',
        aria: { label: { $t: 'layouts:opsMain' } },
        layout: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-side',
        part: 'layout:scale-region',
        props: { axis: 'x', minWidth: 200 },
        aria: { label: { $t: 'layouts:opsSide' } },
        layout: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
        children: [{ slot: 'side' }]
      },
      {
        id: 'ops-log',
        part: 'layout:native-region',
        aria: { label: { $t: 'layouts:opsLog' } },
        layout: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 },
        children: [{ slot: 'log' }]
      }
    ]
  }
})
`

/** Messages for the region labels. */
const MESSAGES = `import { defineMessages } from '@migaia/part-host'
export const layoutMessages = {
  en: { opsMain: 'Main', opsSide: 'Side', opsLog: 'Log' },
  zh: { opsMain: '主内容', opsSide: '侧栏', opsLog: '日志' }
} as const
export default defineMessages({ defaultLocale: 'en', catalogs: 'layoutMessages' })
`

/** Writes a project-relative file. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, dirname(rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Local Demo copy with the ops board applied to the Orders page. */
function demoWithBoard(): string {
  const root = join(mkdtempSync(join(tmpdir(), 'partom-layout-agent-')), 'demo')
  tempDirs.push(dirname(root))
  cpSync(join(REPO_ROOT, 'examples/orders-app'), root, {
    recursive: true,
    filter: (src) => !src.includes('node_modules') && !src.includes('.generated')
  })
  put(root, 'layouts/ops-board.ts', LAYOUT)
  put(root, 'messages/layouts.ts', MESSAGES)
  const orders = JSON.parse(readFileSync(join(root, 'pages/orders.json'), 'utf8')) as object
  put(root, 'pages/orders.json', JSON.stringify({ ...orders, layout: 'ops-board' }, null, 2))
  return root
}

/** Calls one MCP tool and returns its result as JSON text and value. */
async function tool(
  root: string,
  name: string,
  args: Record<string, unknown>
): Promise<{ text: string; value: Record<string, unknown> }> {
  const value = (await executeMcpTool(root, name, args)) as Record<string, unknown>
  return { text: JSON.stringify(value), value }
}

describe('custom layouts through MCP addresses', () => {
  it('finds a region by id and by its layout title, with exact locations', async () => {
    const root = demoWithBoard()
    const byId = await tool(root, 'graph_find', { query: 'ops-side' })
    expect(byId.text).toContain(SIDE)
    expect(byId.text).toMatch(/layouts\/ops-board\.ts/)
    const byTitle = await tool(root, 'graph_find', { query: '运营看板' })
    expect(byTitle.text).toContain('"layout:ops-board"')
  })

  it('reads a region node with its part, props and cell', async () => {
    const root = demoWithBoard()
    const node = (await tool(root, 'graph_node', { address: SIDE })).value as {
      part?: { key?: string }
      props?: unknown
      layout?: unknown
    }
    expect(node.part?.key).toBe('part:layout:scale-region')
    expect(node.props).toEqual({ axis: 'x', minWidth: 200 })
    expect(node.layout).toEqual({ colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 })
  })

  it('lists the region parts with typed props in the part catalog', async () => {
    const root = demoWithBoard()
    const catalog = (await tool(root, 'catalog_parts', { origin: 'plugin', limit: 500 })).text
    for (const id of [
      'layout:grid',
      'layout:card-region',
      'layout:native-region',
      'layout:scale-region'
    ])
      expect(catalog, id).toContain(`"part:${id}"`)
    const scale = (await tool(root, 'graph_part', { address: 'part:layout:scale-region' })).text
    for (const prop of ['axis', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'step'])
      expect(scale, prop).toContain(`"${prop}"`)
    expect(scale).toMatch(/"axis"[\s\S]*?"x"[\s\S]*?"y"/)
  })

  it('edits a region by address: dry run first, then write, and the check follows', async () => {
    const root = demoWithBoard()
    const file = join(root, 'layouts/ops-board.ts')
    const before = readFileSync(file, 'utf8')
    const dry = await tool(root, 'edit_node', {
      address: SIDE,
      command: 'set-prop',
      payload: { name: 'axis', value: 'y' },
      dryRun: true
    })
    expect(dry.text).toMatch(/axis/)
    expect(readFileSync(file, 'utf8')).toBe(before)
    await tool(root, 'edit_node', {
      address: SIDE,
      command: 'set-prop',
      payload: { name: 'axis', value: 'y' }
    })
    const node = (await tool(root, 'graph_node', { address: SIDE })).value as { props?: unknown }
    expect(node.props).toEqual({ axis: 'y', minWidth: 200 })

    // Widen the side region over the main region: the scoped check reports it by address.
    await tool(root, 'edit_node', {
      address: SIDE,
      command: 'set-layer',
      payload: { layer: 'layout', value: { colStart: 7, colSpan: 6, rowStart: 1, rowSpan: 4 } }
    })
    const check = (await tool(root, 'project_check', { address: 'layout:ops-board' })).value
    const findings = ((check as { findings?: unknown[] }).findings ?? check) as Array<{
      address?: string
      related?: string[]
      message?: string
    }>
    const overlap = (Array.isArray(findings) ? findings : []).filter(
      (f) =>
        [f.address, ...(f.related ?? [])].includes(SIDE) &&
        [f.address, ...(f.related ?? [])].includes('node:layout:ops-board/ops-main')
    )
    expect(overlap, JSON.stringify(check)).toHaveLength(1)
  })
})
