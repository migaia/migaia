/**
 * Acceptance tests for shadcn primitive composites (tree, top-nav, download-button, transfer-list,
 * multi-select), editable SKU cells emitting `{ rowKey, column, value }`, custom TSX slot
 * overrides, and slot contract category validation.
 */
import './dom-setup.ts'
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  HostErrorCode,
  scanProject,
  type IGenerateTarget
} from '@migaia/part-host'
import { testDomWindow, type ITestDomWindow } from './dom-setup.ts'
import { ShadcnCellInput, type ICellChangeDetail } from '../src/parts/cell-input/index.tsx'
import { ShadcnCellNumber } from '../src/parts/cell-number/index.tsx'

/** Minimal fragment JSON node shape walked for primitive-only composition audit. */
type IFragmentNodeShape = {
  readonly id: string
  readonly part: string
  readonly fragment?: string
  readonly children?: readonly IFragmentNodeShape[]
}

/** Minimal JSDOM environment harness. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly window: ITestDomWindow
  readonly cleanup: () => void
}

/** The five declarative composite fragments shipped in `src/fragments/`. */
const COMPOSITE_FRAGMENT_IDS: readonly string[] = [
  'tree',
  'top-nav',
  'download-button',
  'transfer-list',
  'multi-select'
]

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
  /** Imported target module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Mounts a fresh container in the shared JSDOM document for interactive cell input tests. */
function createDomHarness(): IDomHarness {
  /** Fresh mount container attached to `document.body`. */
  const container = testDomWindow.document.createElement('div')
  testDomWindow.document.body.appendChild(container)
  /** React 19 root. */
  const root = createRoot(container)
  return {
    container,
    root,
    window: testDomWindow,
    cleanup(): void {
      act(() => {
        root.unmount()
      })
      container.remove()
    }
  }
}

/** Recursively collects every non-empty `node.part` referenced inside a fragment tree. */
function collectFragmentParts(node: IFragmentNodeShape, out: string[]): void {
  if (node.part.length > 0) out.push(node.part)
  for (const child of node.children ?? []) collectFragmentParts(child, out)
}

/** Sets a controlled React `<input>` value via the native prototype setter and dispatches `input`. */
function setNativeInputValue(
  win: Window & typeof globalThis,
  input: HTMLInputElement,
  nextValue: string
): void {
  /** Native HTMLInputElement value property descriptor. */
  const desc = Object.getOwnPropertyDescriptor(win.HTMLInputElement.prototype, 'value')
  if (desc?.set !== undefined) Reflect.apply(desc.set, input, [nextValue])
  input.dispatchEvent(new win.Event('input', { bubbles: true }))
}

describe('shadcn primitive composites, editable SKU cells, and custom slots', () => {
  it('composes all five composite fragments exclusively from shadcn primitives with no monolithic parts', () => {
    /** Directories holding fragments and primitive parts. */
    const fragmentsDir = resolve(import.meta.dirname, '../src/fragments')
    const partsDir = resolve(import.meta.dirname, '../src/parts')

    for (const id of COMPOSITE_FRAGMENT_IDS) {
      // None of the five composites may exist as a monolithic part under `src/parts/`.
      expect(existsSync(join(partsDir, id))).toBe(false)

      /** Parsed fragment JSON file. */
      const fragmentPath = join(fragmentsDir, `${id}.json`)
      expect(existsSync(fragmentPath)).toBe(true)
      const parsed = JSON.parse(readFileSync(fragmentPath, 'utf8')) as {
        readonly id: string
        readonly root: IFragmentNodeShape
      }
      expect(parsed.id).toBe(id)

      /** All parts used throughout the fragment subtree. */
      const usedParts: string[] = []
      collectFragmentParts(parsed.root, usedParts)
      expect(usedParts.length).toBeGreaterThan(0)
      for (const ref of usedParts) {
        expect(ref.startsWith('shadcn:')).toBe(true)
        const localName = ref.slice('shadcn:'.length)
        expect(existsSync(join(partsDir, localName, 'index.tsx'))).toBe(true)
      }
    }
  })

  it('emits rowKey, column, and new value from editable SKU table cells on change', () => {
    /** Isolated DOM harness for editable SKU cells. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)
    /** Captured text cell change details. */
    const textEvents: ICellChangeDetail<string>[] = []
    /** Captured numeric cell change details. */
    const numberEvents: {
      readonly rowKey: string | number
      readonly column: string
      readonly value: number
    }[] = []
    /** Editable SKU cells tree created outside `act` to keep callback nesting at depth 1. */
    const cellsTree = createElement(
      'div',
      null,
      createElement(ShadcnCellInput, {
        rowKey: 'SKU-1001',
        column: 'title',
        value: 'Aurora',
        testId: 'sku-title-cell',
        onChange: (detail) => {
          textEvents.push(detail)
        }
      }),
      createElement(ShadcnCellNumber, {
        rowKey: 'SKU-1001',
        column: 'price',
        value: 299,
        min: 1,
        testId: 'sku-price-cell',
        onChange: (detail) => {
          numberEvents.push(detail)
        }
      })
    )

    act(() => {
      harness.root.render(cellsTree)
    })

    /** Mounted text and number cell inputs. */
    const titleInput = harness.container.querySelector(
      '[data-testid="sku-title-cell"]'
    ) as HTMLInputElement
    const priceInput = harness.container.querySelector(
      '[data-testid="sku-price-cell"]'
    ) as HTMLInputElement

    act(() => {
      setNativeInputValue(harness.window, titleInput, 'Aurora Pro')
      setNativeInputValue(harness.window, priceInput, '349')
    })

    expect(textEvents).toEqual([{ rowKey: 'SKU-1001', column: 'title', value: 'Aurora Pro' }])
    expect(numberEvents).toEqual([{ rowKey: 'SKU-1001', column: 'price', value: 349 }])
  })

  it('renders a custom user TSX part directly in a top-nav slot and rejects disallowed slot contracts', async () => {
    /** Temporary project overriding `shadcn:top-nav` `brand` slot with a custom TSX part. */
    const projectDir = mkdtempSync(join(tmpdir(), 'part-shadcn-slots-'))
    tempDirs.push(projectDir)
    /** Workspace shadcn plugin path. */
    const shadcnPlugin = resolve(import.meta.dirname, '..')

    writeFileSync(
      join(projectDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'nav-slots' })
    )
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: [${JSON.stringify(shadcnPlugin)}] })\n`
    )
    mkdirSync(join(projectDir, 'parts', 'custom-brand'), { recursive: true })
    writeFileSync(
      join(projectDir, 'parts', 'custom-brand', 'index.tsx'),
      [
        "import { definePart, type IRootProps } from '@migaia/part-host'",
        "export default definePart({ component: 'CustomBrandLogo', props: { title: 'string' }, events: [] })",
        'export function CustomBrandLogo(props: { readonly title?: string } & IRootProps) {',
        '  return <span data-testid="custom-brand">{props.title}</span>',
        '}'
      ].join('\n')
    )
    mkdirSync(join(projectDir, 'pages'), { recursive: true })
    writeFileSync(
      join(projectDir, 'pages', 'shell.json'),
      JSON.stringify(
        {
          id: 'shell',
          route: '/',
          root: {
            id: 'app-top-nav',
            part: '',
            fragment: 'shadcn:top-nav',
            slots: {
              brand: { part: 'custom-brand', props: { title: 'Tianshu Admin' } }
            }
          }
        },
        null,
        2
      )
    )

    /** Scanned project and graph. */
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])

    /** Emitted code directly imports and renders `CustomBrandLogo` inside the expanded top-nav. */
    const target = await loadReactTarget()
    const outDir = join(projectDir, '.generated')
    const emitted = target.emit(project, graph, { outDir, dev: false })
    const pageCode = emitted.get(join(outDir, 'pages', 'shell.tsx')) ?? ''
    expect(pageCode).toContain('CustomBrandLogo as Part_custom_brand')
    expect(pageCode).toContain('<Part_custom_brand')
    expect(pageCode).toContain('title={"Tianshu Admin"}')

    // Missing required `brand` slot and undeclared slot name fail contract check.
    writeFileSync(
      join(projectDir, 'pages', 'bad-slots.json'),
      JSON.stringify(
        {
          id: 'bad-slots',
          route: '/bad',
          root: {
            id: 'broken-nav',
            part: '',
            fragment: 'shadcn:top-nav',
            slots: { unknownSlot: { part: 'shadcn:badge' } }
          }
        },
        null,
        2
      )
    )
    const badProject = await scanProject(projectDir)
    const badFindings = checkProject(badProject)
    expect(badFindings.some((f) => f.message.includes(HostErrorCode.MISSING_REQUIRED_SLOT))).toBe(
      true
    )
    expect(badFindings.some((f) => f.message.includes(HostErrorCode.UNKNOWN_SLOT))).toBe(true)

    // Contract doctor rejects placing a disallowed material category (e.g. `layout`) in a component-only slot.
    /** Built contract + doctor modules for slot category validation. */
    const contractMod = (await import(
      pathToFileURL(resolve(import.meta.dirname, '../../part-contract/dist/index.js')).href
    )) as {
      readonly createRuleEngine: (opts: {
        readonly rules: readonly unknown[]
        readonly catalog: {
          readonly get: (id: string) => unknown
          readonly majors: () => string[]
          readonly writesFor: () => string[]
        }
      }) => {
        readonly run: (
          phase: 'authored',
          blueprint: unknown
        ) => readonly { readonly messageKey: string; readonly path: string }[]
      }
    }
    const doctorMod = (await import(
      pathToFileURL(resolve(import.meta.dirname, '../../part-contract/dist/doctor/index.js')).href
    )) as { readonly structureRules: readonly unknown[] }

    /** Catalog declaring `top-nav@1` with a `brand` slot restricted to `categories: ['component']`. */
    const catalogMap = new Map<string, unknown>([
      [
        'top-nav@1',
        {
          kind: 'part',
          id: 'top-nav@1',
          slots: { brand: { categories: ['component'], max: 1 } }
        }
      ],
      ['custom-brand@1', { kind: 'part', id: 'custom-brand@1', editor: { category: 'component' } }],
      ['shell-grid@1', { kind: 'part', id: 'shell-grid@1', editor: { category: 'layout' } }]
    ])
    /** Rule engine bound to `structureRules` and the test catalog. */
    const engine = contractMod.createRuleEngine({
      rules: doctorMod.structureRules,
      catalog: { get: (id: string) => catalogMap.get(id), majors: () => [], writesFor: () => [] }
    })

    /** Allowed component in `brand` slot passes with zero issues. */
    const okIssues = engine.run('authored', {
      id: 'nav-ok',
      version: 1,
      root: { tag: 'top-nav@1', facets: { slots: { brand: [{ tag: 'custom-brand@1' }] } } }
    })
    expect(okIssues).toEqual([])

    /** Disallowed `layout` category in `brand` slot fails with `slot.accepts`. */
    const rejectedIssues = engine.run('authored', {
      id: 'nav-bad-category',
      version: 1,
      root: { tag: 'top-nav@1', facets: { slots: { brand: [{ tag: 'shell-grid@1' }] } } }
    })
    expect(
      rejectedIssues.some((issue) => issue.messageKey === 'slot.accepts' && issue.path === 'brand')
    ).toBe(true)
  })
})
