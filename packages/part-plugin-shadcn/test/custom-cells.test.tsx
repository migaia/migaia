/**
 * Acceptance tests for data table custom cells (`role: 'cell'`): a column naming a cell part
 * generates a static `cells` map without runtime lookup and a graph `uses-cell` edge, and a column
 * naming a missing or non-cell part fails at build time. The host table is a project part with a
 * `columns` prop; the shadcn table is composed from parts and takes no columns.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  generate,
  HostErrorCode,
  scanProject,
  type IGenerateTarget
} from '@migaia/part-host'

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []

afterEach(() => {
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

/** Source code for the temp project's `parts/data-table/index.tsx` host taking `columns`. */
const DATA_TABLE_SOURCE = [
  "import { definePart } from '@migaia/part-host'",
  "export default definePart({ component: 'DataTable', props: { columns: 'columns' }, events: [] })",
  'export function DataTable() {',
  '  return null',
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
  mkdirSync(join(dir, 'parts', 'data-table'), { recursive: true })
  writeFileSync(join(dir, 'parts', 'data-table', 'index.tsx'), DATA_TABLE_SOURCE)
  mkdirSync(join(dir, 'pages'), { recursive: true })
  writeFileSync(
    join(dir, 'pages', 'orders.json'),
    JSON.stringify(
      {
        id: 'orders',
        route: '/orders',
        root: {
          id: 'orders-table',
          part: 'data-table',
          props: { columns }
        }
      },
      null,
      2
    )
  )
  return dir
}

describe('DataTable custom cell static codegen', () => {
  it('generates static cell imports, records uses-cell graph edges, and passes a module-constant cells map', async () => {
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
