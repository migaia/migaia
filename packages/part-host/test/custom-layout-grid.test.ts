/**
 * Custom grid layouts (Addendum 39 §2b, reviewer-owned; do not edit): the node `layout` layer, the
 * grid-cell check, agent addressing (`node:layout:<id>/<nodeId>`, find, suggestions), graph node
 * queries and tree edit commands on a layout tree addressed as page `layout:<id>`. Parts are local
 * fixtures, so the rules must be generic over any grid container, never tied to part ids.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  executeEditCommand,
  findInProject,
  queryImpact,
  queryNode,
  resolveAddressOrThrow,
  scanProject
} from '../src/index.ts'

/** Temporary project roots removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** One region cell in 1-based grid lines. */
type ICell = { colStart: number; colSpan: number; rowStart: number; rowSpan: number }

/** Reference cells: main 8×4, side 4×4, log 12×2 on a 12-column grid. */
const BOARD: Record<'main' | 'side' | 'log', ICell> = {
  main: { colStart: 1, colSpan: 8, rowStart: 1, rowSpan: 4 },
  side: { colStart: 9, colSpan: 4, rowStart: 1, rowSpan: 4 },
  log: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 2 }
}

/** Layout source with optional cell overrides and an optional slot name for the log region. */
function layoutSource(cells: Partial<typeof BOARD> = {}, logSlot = 'log'): string {
  const c = { ...BOARD, ...cells }
  return `import { defineLayout } from '@migaia/part-host'

export default defineLayout({
  title: { zh: '运营看板', en: 'Ops board' },
  slots: { content: { required: true }, side: {}, log: {} },
  root: {
    id: 'ops-grid',
    part: 'grid-box',
    layout: { display: 'grid', columns: '12', rowHeight: '80px', gap: '4' },
    children: [
      {
        id: 'ops-main',
        part: 'card-panel',
        aria: { label: { $t: 'layouts:opsMain' } },
        layout: ${JSON.stringify(c.main)},
        children: [{ slot: 'content' }]
      },
      {
        id: 'ops-side',
        part: 'scale-panel',
        props: { axis: 'x', minWidth: 200 },
        aria: { label: { $t: 'layouts:opsSide' } },
        layout: ${JSON.stringify(c.side)},
        children: [{ slot: 'side' }]
      },
      {
        id: 'ops-log',
        part: 'native-panel',
        aria: { label: { $t: 'layouts:opsLog' } },
        layout: ${JSON.stringify(c.log)},
        children: [{ slot: '${logSlot}' }]
      }
    ]
  }
})
`
}

/** Writes `text` at project-relative `rel`, creating folders. */
function put(root: string, rel: string, text: string): void {
  mkdirSync(join(root, dirname(rel)), { recursive: true })
  writeFileSync(join(root, rel), text)
}

/** Creates a project with four local region parts, the ops board layout and a page using it. */
function createProject(layout = layoutSource()): string {
  const root = mkdtempSync(join(tmpdir(), 'tianshu-custom-layout-'))
  tempDirs.push(root)
  put(root, 'part.project.json', JSON.stringify({ org: 'acme', project: 'ops' }))
  const parts: Record<string, string> = {
    'grid-box': `{ component: 'GridBox', props: {}, events: [], container: true }`,
    'card-panel': `{ component: 'CardPanel', props: {}, events: [], container: true }`,
    'native-panel': `{ component: 'NativePanel', props: {}, events: [], container: true }`,
    'scale-panel': `{ component: 'ScalePanel', props: { axis: { type: 'string', options: ['x', 'y'] }, minWidth: 'number', minHeight: 'number', maxWidth: 'number', maxHeight: 'number', step: 'number' }, events: ['resize'], container: true }`
  }
  for (const [id, spec] of Object.entries(parts)) {
    const component = /component: '(\w+)'/.exec(spec)?.[1] ?? 'Part'
    put(
      root,
      `parts/${id}/index.tsx`,
      `import { definePart } from '@migaia/part-host'
export default definePart(${spec})
export function ${component}(props: any) { return props.children ?? null }
`
    )
  }
  put(
    root,
    'messages/layouts.ts',
    `import { defineMessages } from '@migaia/part-host'
export const layoutMessages = {
  en: { opsMain: 'Main', opsSide: 'Side', opsLog: 'Log' },
  zh: { opsMain: '主内容', opsSide: '侧栏', opsLog: '日志' }
} as const
export default defineMessages({ defaultLocale: 'en', catalogs: 'layoutMessages' })
`
  )
  put(root, 'layouts/ops-board.ts', layout)
  put(
    root,
    'pages/orders.json',
    JSON.stringify({
      id: 'orders',
      route: '/orders',
      layout: 'ops-board',
      root: {
        id: 'orders-body',
        part: 'card-panel',
        layout: { display: 'flex', direction: 'column', gap: '2' }
      }
    })
  )
  return root
}

/** Scans `root` and returns the project, its graph and its check findings. */
async function load(root: string) {
  const project = await scanProject(root)
  const graph = buildGraph(project)
  return { project, graph, findings: checkProject(project) }
}

/** Finding messages that name all `ids`. */
function naming(findings: unknown, ...ids: string[]): Array<{ message: string; code?: unknown }> {
  const list = (
    Array.isArray(findings) ? findings : ((findings as { problems?: unknown[] }).problems ?? [])
  ) as Array<{
    message: string
    code?: unknown
  }>
  return list.filter((f) => ids.every((id) => f.message.includes(id)))
}

/** Every finding message, for readable assertion output. */
function messages(findings: unknown): string[] {
  return naming(findings).map((f) => f.message)
}

describe('custom grid layouts', () => {
  it('keeps and validates the node layout layer on layout and page nodes', async () => {
    const { project, findings } = await load(createProject())
    const layout = project.units.get('layout:ops-board')
    const root = (
      layout?.config as { root?: { layout?: unknown; children?: unknown[] } } | undefined
    )?.root
    expect(root?.layout).toEqual({ display: 'grid', columns: '12', rowHeight: '80px', gap: '4' })
    expect((root?.children?.[1] as { layout?: unknown } | undefined)?.layout).toEqual(BOARD.side)
    const page = project.pages.find((p) => p.id === 'orders')
    expect((page?.root as { layout?: unknown } | undefined)?.layout).toEqual({
      display: 'flex',
      direction: 'column',
      gap: '2'
    })
    expect(messages(findings)).toEqual([])
    // The layer is understood, not just carried: a malformed value is a finding on that node.
    const bad = createProject()
    put(
      bad,
      'pages/orders.json',
      JSON.stringify({
        id: 'orders',
        route: '/orders',
        layout: 'ops-board',
        root: { id: 'orders-body', part: 'card-panel', layout: { colSpan: 'wide', colz: 2 } }
      })
    )
    const badFindings = (await load(bad)).findings
    expect(
      naming(badFindings, 'orders-body', 'colSpan'),
      messages(badFindings).join('\n')
    ).toHaveLength(1)
    expect(
      naming(badFindings, 'orders-body', 'colz'),
      messages(badFindings).join('\n')
    ).toHaveLength(1)
  })

  it('reports overlapping, out-of-grid, below-one and duplicate-slot cells as coded findings', async () => {
    const overlap = await load(createProject(layoutSource({ log: { ...BOARD.log, rowStart: 4 } })))
    const both = naming(overlap.findings, 'ops-log', 'ops-main')
    expect(both, messages(overlap.findings).join('\n')).toHaveLength(1)
    expect(String(both[0]?.code)).toMatch(/^[A-Z][A-Z_]+$/)
    // The finding is addressable: it points at one region and relates the other.
    const finding = both[0] as { address?: string; related?: readonly string[] }
    const pair = ['node:layout:ops-board/ops-log', 'node:layout:ops-board/ops-main']
    expect(pair).toContain(finding.address)
    expect(finding.related ?? []).toContain(pair.find((a) => a !== finding.address))

    const outside = await load(createProject(layoutSource({ side: { ...BOARD.side, colSpan: 6 } })))
    expect(
      naming(outside.findings, 'ops-side', '12'),
      messages(outside.findings).join('\n')
    ).toHaveLength(1)

    const below = await load(createProject(layoutSource({ main: { ...BOARD.main, rowStart: 0 } })))
    expect(naming(below.findings, 'ops-main'), messages(below.findings).join('\n')).toHaveLength(1)

    const dup = await load(createProject(layoutSource({}, 'side')))
    expect(naming(dup.findings, 'side', 'ops-log'), messages(dup.findings).join('\n')).toHaveLength(
      1
    )
  })

  it('resolves layout node addresses to their exact source location, with suggestions on typos', async () => {
    const root = createProject()
    const { project, graph } = await load(root)
    const source = readFileSync(join(root, 'layouts/ops-board.ts'), 'utf8').split('\n')
    const line = source.findIndex((l) => l.includes("id: 'ops-side'")) + 1
    const hit = resolveAddressOrThrow(project, graph, 'node:layout:ops-board/ops-side')
    expect(hit.loc.file).toMatch(/layouts\/ops-board\.ts$/)
    expect(hit.loc.line).toBe(line)
    expect(
      resolveAddressOrThrow(project, graph, 'node:layout:ops-board/ops-side#prop.axis').canonical
    ).toBe('node:layout:ops-board/ops-side#prop.axis')
    expect(resolveAddressOrThrow(project, graph, 'layout:ops-board').loc.file).toMatch(
      /ops-board\.ts$/
    )
    let caught: unknown
    try {
      resolveAddressOrThrow(project, graph, 'node:layout:ops-board/ops-sid')
    } catch (err) {
      caught = err
    }
    expect((caught as { code?: string }).code).toBe('UNKNOWN_ADDRESS')
    expect(JSON.stringify(caught)).toContain('node:layout:ops-board/ops-side')
  })

  it('finds layout nodes by id and layouts by their localized title', async () => {
    const { project } = await load(createProject())
    const byId = findInProject(project, { query: 'ops-side' }).items.map((i) => i.address)
    expect(byId).toContain('node:layout:ops-board/ops-side')
    const byTitle = findInProject(project, { query: '运营看板' }).items.map((i) => i.address)
    expect(byTitle).toContain('layout:ops-board')
  })

  it('answers node and impact queries for layout nodes with props and cells', async () => {
    const { graph } = await load(createProject())
    const node = queryNode(graph, 'layout:ops-board', 'ops-side') as
      | { part?: { key?: string }; props?: unknown; layout?: unknown }
      | undefined
    expect(node?.part?.key).toBe('part:scale-panel')
    expect(node?.props).toEqual({ axis: 'x', minWidth: 200 })
    expect(node?.layout).toEqual(BOARD.side)
    expect(JSON.stringify(queryImpact(graph, 'layout:ops-board'))).toContain('orders')
  })

  it('edits a layout tree addressed as page layout:<id> through the shared tree commands', async () => {
    const root = createProject()
    const setProp = executeEditCommand(root, 'set-prop', {
      page: 'layout:ops-board',
      nodeId: 'ops-side',
      name: 'axis',
      value: 'y'
    })
    expect(setProp.ok).toBe(true)
    expect(setProp.file).toMatch(/layouts\/ops-board\.ts$/)
    executeEditCommand(root, 'set-layer', {
      page: 'layout:ops-board',
      nodeId: 'ops-log',
      layer: 'layout',
      value: { colStart: 1, colSpan: 12, rowStart: 5, rowSpan: 3 }
    })
    executeEditCommand(root, 'add-node', {
      page: 'layout:ops-board',
      parentId: 'ops-log',
      node: { id: 'ops-log-note', part: 'native-panel' }
    })
    const { graph, findings } = await load(root)
    expect((queryNode(graph, 'layout:ops-board', 'ops-side') as { props?: unknown }).props).toEqual(
      {
        axis: 'y',
        minWidth: 200
      }
    )
    expect(
      (queryNode(graph, 'layout:ops-board', 'ops-log') as { layout?: unknown }).layout
    ).toEqual({
      colStart: 1,
      colSpan: 12,
      rowStart: 5,
      rowSpan: 3
    })
    expect(queryNode(graph, 'layout:ops-board', 'ops-log-note')).toBeDefined()
    expect(messages(findings)).toEqual([])
    let caught: unknown
    try {
      executeEditCommand(root, 'set-prop', {
        page: 'layout:missing',
        nodeId: 'ops-side',
        name: 'axis',
        value: 'x'
      })
    } catch (err) {
      caught = err
    }
    expect((caught as { code?: string }).code).toMatch(/^[A-Z][A-Z_]+$/)
  })

  it('applies a designer change to several cells as one batch edit with undo values', async () => {
    const root = createProject()
    const result = executeEditCommand(root, 'batch-nodes', {
      page: 'layout:ops-board',
      action: 'set-layer',
      layer: 'layout',
      values: {
        'ops-main': { colStart: 1, colSpan: 12, rowStart: 1, rowSpan: 4 },
        'ops-side': { colStart: 9, colSpan: 4, rowStart: 5, rowSpan: 4 },
        'ops-log': { colStart: 1, colSpan: 12, rowStart: 9, rowSpan: 2 }
      }
    })
    expect(result.ok).toBe(true)
    // One command, one undo step: the previous cells of every touched region come back.
    expect(Object.keys(result.previousValues ?? {}).sort()).toEqual([
      'ops-log',
      'ops-main',
      'ops-side'
    ])
    const { graph, findings } = await load(root)
    expect(
      (queryNode(graph, 'layout:ops-board', 'ops-side') as { layout?: unknown }).layout
    ).toEqual({
      colStart: 9,
      colSpan: 4,
      rowStart: 5,
      rowSpan: 4
    })
    expect(messages(findings)).toEqual([])
  })
})
