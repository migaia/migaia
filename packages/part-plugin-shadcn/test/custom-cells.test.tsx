/**
 * Acceptance tests for DataTable custom cell renderers (`role: 'cell'`): verifies custom JSX cell
 * rendering with `value`, `row`, and `cellProps`, static `cells` generation without runtime lookup,
 * graph `uses-cell` edge emission, and build-time rejection of missing or non-cell parts.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement, useState, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  generate,
  HostErrorCode,
  scanProject,
  type ICellRenderProps,
  type IGenerateTarget
} from '@migaia/part-host'
import { ShadcnTable } from '../src/parts/table/index.tsx'

/** Minimal JSDOM environment harness. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly cleanup: () => void
}

/** Extra JSON-literal props forwarded to `OrderStatusCell`. */
type IOrderStatusCellExtras = {
  readonly showIcon?: boolean
  readonly tone?: string
}

/** Workspace require scoped to load JSDOM without touching package manifests. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []
/** Active DOM harnesses cleaned up after each test. */
const activeHarnesses: IDomHarness[] = []

afterEach(() => {
  while (activeHarnesses.length > 0) activeHarnesses.pop()?.cleanup()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Loads the built React codegen target from `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built React target module URL. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/index.js')
  ).href
  /** Imported module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Creates an isolated JSDOM harness for React 19 rendering. */
function createDomHarness(): IDomHarness {
  /** JSDOM constructor. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => {
      readonly window: Window & typeof globalThis
    }
  }
  /** Isolated browser window. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  /** Previous globals restored on cleanup. */
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    actEnv: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Root DOM container. */
  const container = dom.window.document.getElementById('root') as HTMLDivElement
  /** React 19 root. */
  const root = createRoot(container)
  return {
    container,
    root,
    cleanup(): void {
      act(() => {
        root.unmount()
      })
      dom.window.close()
      Object.assign(globalThis, {
        window: prev.window,
        document: prev.document,
        HTMLElement: prev.HTMLElement,
        IS_REACT_ACT_ENVIRONMENT: prev.actEnv
      })
    }
  }
}

/**
 * Custom `role: 'cell'` JSX component rendering an icon and badge from `value`, `row`, and
 * `cellProps`.
 */
function OrderStatusCell(props: ICellRenderProps<IOrderStatusCellExtras>) {
  /** Local hook state verifying custom cells are mounted as React components (not called directly). */
  const [renderedTag] = useState('mounted-hook')
  /** Stringified status value from the cell. */
  const status = String(props.value ?? '')
  /** Order number read from the full `row` record. */
  const orderNo = String(props.row.orderNo ?? '')
  return createElement(
    'span',
    {
      'data-testid': `status-cell-${orderNo}`,
      'data-tone': props.tone ?? 'default',
      'data-hook': renderedTag
    },
    props.showIcon
      ? createElement('svg', { 'data-testid': `status-icon-${orderNo}`, 'aria-hidden': 'true' })
      : null,
    createElement(
      'span',
      { 'data-testid': `status-badge-${orderNo}`, 'data-column': props.column.field },
      `${status} (${orderNo})`
    )
  )
}

/** Builds a cell renderer spy forwarding to `OrderStatusCell` while recording every call. */
function createTrackedOrderStatusCell(
  capturedCalls: ICellRenderProps<IOrderStatusCellExtras>[]
): (cellProps: ICellRenderProps<IOrderStatusCellExtras>) => ReactElement {
  return (cellProps) => {
    capturedCalls.push(cellProps)
    return createElement(OrderStatusCell, cellProps)
  }
}

/** Source code for the temp project's `parts/order-status-cell/index.tsx` unit. */
const ORDER_STATUS_CELL_SOURCE = [
  "import { definePart, type ICellRenderProps } from '@migaia/part-host'",
  'export default definePart({',
  "  component: 'OrderStatusCell',",
  "  role: 'cell',",
  "  props: { showIcon: 'boolean', tone: 'string' },",
  '  events: []',
  '})',
  'export function OrderStatusCell(props: ICellRenderProps<{ readonly showIcon?: boolean; readonly tone?: string }>) {',
  '  return <span>{String(props.value ?? "")}</span>',
  '}'
].join('\n')

/** Creates a temp project containing `order-status-cell` and one table page with `columns`. */
function createCustomCellProject(columns: readonly Readonly<Record<string, unknown>>[]): string {
  /** Temporary project root directory. */
  const dir = mkdtempSync(join(tmpdir(), 'part-shadcn-cells-'))
  tempDirs.push(dir)
  /** Workspace shadcn plugin directory. */
  const shadcnPlugin = resolve(import.meta.dirname, '..')
  writeFileSync(
    join(dir, 'part.project.json'),
    JSON.stringify({ org: 'acme', project: 'cells-demo' })
  )
  writeFileSync(
    join(dir, 'part.config.ts'),
    `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: [${JSON.stringify(shadcnPlugin)}] })\n`
  )
  mkdirSync(join(dir, 'parts', 'order-status-cell'), { recursive: true })
  writeFileSync(join(dir, 'parts', 'order-status-cell', 'index.tsx'), ORDER_STATUS_CELL_SOURCE)
  mkdirSync(join(dir, 'pages'), { recursive: true })
  writeFileSync(
    join(dir, 'pages', 'orders.json'),
    JSON.stringify(
      {
        id: 'orders',
        route: '/orders',
        root: {
          id: 'orders-table',
          part: 'shadcn:table',
          props: { columns }
        }
      },
      null,
      2
    )
  )
  return dir
}

describe('DataTable custom cell rendering and static codegen', () => {
  it('generates static cell imports, records uses-cell graph edges, and renders custom JSX cells', async () => {
    /** Temp project referencing `order-status-cell` on column 1. */
    const projectDir = createCustomCellProject([
      { field: 'orderNo', header: 'Order' },
      {
        field: 'status',
        header: 'Status',
        cell: 'order-status-cell',
        cellProps: { showIcon: true, tone: 'emerald' }
      }
    ])
    /** Scanned project and built graph. */
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])

    /** Relationship graph must contain a `node -> cell part` (`uses-cell`) edge. */
    const cellEdge = graph.edges.find(
      (edge) =>
        edge.from === 'node:orders/orders-table' &&
        edge.to === 'part:order-status-cell' &&
        edge.type === 'uses-cell'
    )
    expect(cellEdge).toBeDefined()

    /**
     * Generated page TSX imports `OrderStatusCell` directly and passes a module-constant `cells`
     * map.
     */
    const outDir = join(projectDir, '.generated')
    const target = await loadReactTarget()
    const emitted = target.emit(project, graph, { outDir, dev: false })
    const pageCode = emitted.get(join(outDir, 'pages', 'orders.tsx')) ?? ''
    expect(pageCode).toContain('OrderStatusCell as Part_order_status_cell')
    expect(pageCode).toContain('CELLS_')
    expect(pageCode).toContain('1: Part_order_status_cell')
    expect(pageCode).toContain('cells={CELLS_')
    // Runtime `columns` constant strips the string `cell` id — no runtime registry lookup.
    expect(pageCode).not.toContain('"cell":"order-status-cell"')

    /**
     * Render `ShadcnTable` with the static `cells` map and verify icon, badge, value, row, and
     * cellProps.
     */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    /** Recorded cell props received by `OrderStatusCell`. */
    const capturedCalls: ICellRenderProps<IOrderStatusCellExtras>[] = []
    /** Spy wrapper forwarding to `OrderStatusCell`. */
    const trackedCell = createTrackedOrderStatusCell(capturedCalls)

    act(() => {
      harness.root.render(
        createElement(ShadcnTable, {
          columns: [
            { field: 'orderNo', header: 'Order' },
            {
              field: 'status',
              header: 'Status',
              cellProps: { showIcon: true, tone: 'emerald' }
            }
          ],
          rows: [
            { id: '1', orderNo: 'ORD-101', status: 'shipped' },
            { id: '2', orderNo: 'ORD-102', status: 'paid' }
          ],
          cells: { 1: trackedCell }
        })
      )
    })

    expect(harness.container.querySelector('[data-testid="status-icon-ORD-101"]')).not.toBeNull()
    expect(
      harness.container.querySelector('[data-testid="status-badge-ORD-101"]')?.textContent
    ).toBe('shipped (ORD-101)')
    expect(
      harness.container
        .querySelector('[data-testid="status-cell-ORD-102"]')
        ?.getAttribute('data-tone')
    ).toBe('emerald')
    expect(
      harness.container
        .querySelector('[data-testid="status-cell-ORD-102"]')
        ?.getAttribute('data-hook')
    ).toBe('mounted-hook')
    expect(capturedCalls).toHaveLength(2)
    expect(capturedCalls[0].value).toBe('shipped')
    expect(capturedCalls[0].row.orderNo).toBe('ORD-101')
    expect(capturedCalls[0].showIcon).toBe(true)
    expect(capturedCalls[0].tone).toBe('emerald')
  })

  it('fails checkProject, buildGraph, and generate when a column references a missing or non-cell part', async () => {
    /** Temp project referencing an unknown cell part id. */
    const missingDir = createCustomCellProject([
      { field: 'status', header: 'Status', cell: 'missing-status-cell' }
    ])
    const missingProject = await scanProject(missingDir)
    const missingGraph = buildGraph(missingProject)
    const missingFindings = checkProject(missingProject)
    expect(
      missingFindings.some((f) => f.level === 'error' && f.message.includes('missing-status-cell'))
    ).toBe(true)
    expect(missingGraph.problems.some((p) => p.includes('missing-status-cell'))).toBe(true)

    /** Generation must fail with coded `METADATA_PROBLEMS`. */
    const target = await loadReactTarget()
    let caughtCode: string | undefined
    try {
      generate(
        missingProject,
        missingGraph,
        { outDir: join(missingDir, '.generated'), dev: false },
        target
      )
    } catch (error) {
      caughtCode = (error as { readonly code?: string }).code
    }
    expect(caughtCode).toBe(HostErrorCode.METADATA_PROBLEMS)

    /** Temp project referencing an existing part (`shadcn:button`) that lacks `role: 'cell'`. */
    const nonCellDir = createCustomCellProject([
      { field: 'status', header: 'Status', cell: 'shadcn:button' }
    ])
    const nonCellProject = await scanProject(nonCellDir)
    const nonCellGraph = buildGraph(nonCellProject)
    const nonCellFindings = checkProject(nonCellProject)
    expect(
      nonCellFindings.some((f) => f.level === 'error' && f.message.includes("role: 'cell'"))
    ).toBe(true)
    expect(nonCellGraph.problems.some((p) => p.includes("role: 'cell'"))).toBe(true)
  })
})
