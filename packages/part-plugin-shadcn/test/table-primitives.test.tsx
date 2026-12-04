/**
 * Acceptance tests for metadata table primitives (`table-header`, `table-body`, `table-row`,
 * `table-head`, `table-cell` with `marker: 'attrs'`), valid dev-mode `<table>` DOM structure across
 * the product-admin products and orders pages, and `shadcn:select` `valueKey`/`labelKey` binding.
 */
import './dom-setup.ts'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { buildGraph, scanProject, type IGenerateTarget } from '@migaia/part-host'
import { testDomWindow } from './dom-setup.ts'
import tableBodyConfig, { ShadcnTableBody } from '../src/parts/table-body/index.tsx'
import tableCellConfig, { ShadcnTableCell } from '../src/parts/table-cell/index.tsx'
import tableHeadConfig, { ShadcnTableHead } from '../src/parts/table-head/index.tsx'
import tableHeaderConfig, { ShadcnTableHeader } from '../src/parts/table-header/index.tsx'
import tableRowConfig, { ShadcnTableRow } from '../src/parts/table-row/index.tsx'
import { ShadcnTable } from '../src/parts/table/index.tsx'
import { ShadcnSelectContent } from '../src/parts/select-content/index.tsx'
import { ShadcnSelectItem } from '../src/parts/select-item/index.tsx'
import { ShadcnSelectTrigger } from '../src/parts/select-trigger/index.tsx'
import { ShadcnSelect } from '../src/parts/select/index.tsx'

/** Minimal JSDOM environment harness. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly cleanup: () => void
}

/** Temporary directories removed after each test. */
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
  /** Built React target file URL. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/index.js')
  ).href
  /** Imported module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Mounts a fresh container in the shared JSDOM document for table and Select verification. */
function createDomHarness(): IDomHarness {
  /** Mount container attached to `document.body`. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React 19 root. */
  const root = createRoot(container)
  return {
    container,
    root,
    cleanup(): void {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  }
}

describe('metadata table primitives, valid dev table DOM, and category select keys', () => {
  it('declares marker=attrs on all five table sub-primitives and emits wrapper-free dev code for products & orders', async () => {
    expect(tableHeaderConfig.marker).toBe('attrs')
    expect(tableBodyConfig.marker).toBe('attrs')
    expect(tableRowConfig.marker).toBe('attrs')
    expect(tableHeadConfig.marker).toBe('attrs')
    expect(tableCellConfig.marker).toBe('attrs')

    /** Workspace `examples/product-admin` project directory. */
    const adminDir = resolve(import.meta.dirname, '../../../examples/product-admin')
    /** Raw JSON definitions of the products and orders pages. */
    const productsJson = readFileSync(join(adminDir, 'pages', 'products.json'), 'utf8')
    const ordersJson = readFileSync(join(adminDir, 'pages', 'orders.json'), 'utf8')
    for (const jsonText of [productsJson, ordersJson]) {
      expect(jsonText).toContain('"shadcn:table"')
      expect(jsonText).toContain('"shadcn:table-header"')
      expect(jsonText).toContain('"shadcn:table-body"')
      expect(jsonText).toContain('"shadcn:table-row"')
      expect(jsonText).toContain('"shadcn:table-head"')
      expect(jsonText).toContain('"shadcn:table-cell"')
    }

    /** Scan and emit `examples/product-admin` in `dev: true` mode into an isolated temp directory. */
    const outDir = mkdtempSync(join(tmpdir(), 'part-shadcn-dev-tables-'))
    tempDirs.push(outDir)
    const project = await scanProject(adminDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    const target = await loadReactTarget()
    const emitted = target.emit(project, graph, { outDir, dev: true })

    /** Emitted dev TSX for `products.tsx` and `orders.tsx`. */
    const productsTsx = emitted.get(join(outDir, 'pages', 'products.tsx')) ?? ''
    const ordersTsx = emitted.get(join(outDir, 'pages', 'orders.tsx')) ?? ''
    /** Pattern matching an illegal `<div data-node=...>` wrapping a table sub-primitive. */
    const illegalTableDivWrapper =
      /<div\b[^>]*data-node=[^>]*>\s*<Part_shadcn_table_(?:header|body|row|head|cell)\b/

    for (const tsx of [productsTsx, ordersTsx]) {
      expect(tsx).toContain('Part_shadcn_table_header')
      expect(tsx).toContain('Part_shadcn_table_body')
      expect(tsx).toContain('Part_shadcn_table_row')
      expect(tsx).toContain('Part_shadcn_table_head')
      expect(tsx).toContain('Part_shadcn_table_cell')
      expect(tsx).not.toMatch(illegalTableDivWrapper)
    }
  })

  it('renders a valid HTML table hierarchy with dev markers on native elements and zero div children inside thead/tbody/tr', () => {
    /** Isolated DOM harness for table structure validation. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)

    act(() => {
      harness.root.render(
        createElement(
          ShadcnTable,
          { testId: 'products-table' },
          createElement(
            ShadcnTableHeader,
            { attrs: { 'data-node': 'products-thead', 'data-part': 'shadcn:table-header' } },
            createElement(
              ShadcnTableRow,
              { attrs: { 'data-node': 'products-head-row', 'data-part': 'shadcn:table-row' } },
              createElement(ShadcnTableHead, {
                text: 'SKU',
                attrs: { 'data-node': 'ph-sku', 'data-part': 'shadcn:table-head' }
              }),
              createElement(ShadcnTableHead, {
                text: 'Product',
                attrs: { 'data-node': 'ph-product', 'data-part': 'shadcn:table-head' }
              })
            )
          ),
          createElement(
            ShadcnTableBody,
            { attrs: { 'data-node': 'products-tbody', 'data-part': 'shadcn:table-body' } },
            createElement(
              ShadcnTableRow,
              { attrs: { 'data-node': 'product-row', 'data-part': 'shadcn:table-row' } },
              createElement(ShadcnTableCell, {
                text: 'AUR-1001',
                attrs: { 'data-node': 'pc-sku', 'data-part': 'shadcn:table-cell' }
              }),
              createElement(ShadcnTableCell, {
                text: 'Aurora ANC',
                attrs: { 'data-node': 'pc-name', 'data-part': 'shadcn:table-cell' }
              })
            )
          )
        )
      )
    })

    /** Rendered native `<table>` element inside `ShadcnTable`. */
    const table = harness.container.querySelector('table') as HTMLTableElement
    expect(table).not.toBeNull()
    /** Direct table section children must be `THEAD` and `TBODY` (no `DIV`). */
    const sectionTags = Array.from(table.children).map((el) => el.tagName)
    expect(sectionTags).toEqual(['THEAD', 'TBODY'])

    const thead = table.querySelector('thead') as HTMLTableSectionElement
    const tbody = table.querySelector('tbody') as HTMLTableSectionElement
    expect(thead.getAttribute('data-node')).toBe('products-thead')
    expect(tbody.getAttribute('data-node')).toBe('products-tbody')
    expect(Array.from(thead.children).map((el) => el.tagName)).toEqual(['TR'])
    expect(Array.from(tbody.children).map((el) => el.tagName)).toEqual(['TR'])

    /** Direct row children must be `TH` / `TD` with zero `DIV` wrappers mixed in. */
    const headRow = thead.querySelector('tr') as HTMLTableRowElement
    const bodyRow = tbody.querySelector('tr') as HTMLTableRowElement
    expect(headRow.getAttribute('data-node')).toBe('products-head-row')
    expect(bodyRow.getAttribute('data-node')).toBe('product-row')
    expect(Array.from(headRow.children).map((el) => el.tagName)).toEqual(['TH', 'TH'])
    expect(Array.from(bodyRow.children).map((el) => el.tagName)).toEqual(['TD', 'TD'])
    expect(table.querySelectorAll('thead > div, tbody > div, tr > div')).toHaveLength(0)
  })

  it('shows a category API record composed as a select item', () => {
    /** Isolated DOM harness for `ShadcnSelect`. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    /** Sample category records matching `categories-api.list` response shape. */
    const categoryRecords = [
      { id: 'cat-audio', name: 'Audio & Hi-Fi', parentId: null },
      { id: 'cat-wearables', name: 'Wearables', parentId: null }
    ]

    act(() => {
      harness.root.render(
        createElement(
          ShadcnSelect,
          { value: 'cat-audio' },
          createElement(ShadcnSelectTrigger, {
            placeholder: 'Choose a category',
            testId: 'spu-category-select'
          }),
          createElement(
            ShadcnSelectContent,
            null,
            // One item per record, as a template with { $item: 'id' } / { $item: 'name' } emits.
            categoryRecords.map((record) =>
              createElement(ShadcnSelectItem, {
                key: record.id,
                value: record.id,
                text: record.name
              })
            )
          )
        )
      )
    })

    /** Rendered select trigger displaying the resolved category label. */
    const trigger = harness.container.querySelector(
      '[data-testid="spu-category-select"]'
    ) as HTMLElement
    expect(trigger).not.toBeNull()
    expect(trigger.textContent).toContain('Audio & Hi-Fi')
  })

  it('reports press when a table row is clicked', () => {
    /** DOM harness. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    /** Press count. */
    let presses = 0
    act(() => {
      harness.root.render(
        createElement(
          ShadcnTable,
          null,
          createElement(
            ShadcnTableBody,
            null,
            createElement(ShadcnTableRow, { testId: 'row', onPress: () => (presses += 1) })
          )
        )
      )
    })
    expect(tableRowConfig.events).toEqual(['press'])
    act(() => {
      ;(harness.container.querySelector('[data-testid="row"]') as HTMLElement).click()
    })
    expect(presses).toBe(1)
  })

  it('shows the placeholder in a table cell whose text is empty', () => {
    /** DOM harness. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    act(() => {
      harness.root.render(
        createElement(
          ShadcnTable,
          null,
          createElement(
            ShadcnTableBody,
            null,
            createElement(
              ShadcnTableRow,
              null,
              createElement(ShadcnTableCell, { text: '', placeholder: '—', testId: 'empty' }),
              createElement(ShadcnTableCell, { text: '1.2.0', placeholder: '—', testId: 'full' })
            )
          )
        )
      )
    })
    expect(
      ['empty', 'full'].map(
        (id) => harness.container.querySelector(`[data-testid="${id}"]`)?.textContent
      )
    ).toEqual(['—', '1.2.0'])
  })
})
