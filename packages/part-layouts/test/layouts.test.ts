/**
 * Acceptance tests for `@migaia/part-layouts`: layout metadata contracts, misplaced region
 * validation errors, editor region discovery, and interactive region focus/collapse behavior.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { describe, expect, it } from 'vitest'
import { LayoutRegionId, SHELL_GRID_REGIONS } from '../src/index.ts'
import regionConfig, { LayoutRegion } from '../src/parts/region/index.tsx'
import shellGridConfig, { LayoutShellGrid } from '../src/parts/shell-grid/index.tsx'
import splitterConfig, { LayoutSplitter } from '../src/parts/splitter/index.tsx'

/** Workspace require scoped to load JSDOM without altering package dependencies. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Loads `part-contract` validation and doctor layout rules from built artifacts. */
async function loadLayoutContractTools(): Promise<{
  readonly validateDescriptor: (descriptor: unknown) => unknown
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
    ) => readonly { readonly code: string; readonly path: string; readonly messageKey: string }[]
  }
  readonly layoutRules: readonly unknown[]
}> {
  /** Built `@migaia/part-contract` entry URL. */
  const contractUrl = pathToFileURL(
    resolve(import.meta.dirname, '../../part-contract/dist/index.js')
  ).href
  /** Built `@migaia/part-contract/doctor` entry URL. */
  const doctorUrl = pathToFileURL(
    resolve(import.meta.dirname, '../../part-contract/dist/doctor/index.js')
  ).href
  const [contractMod, doctorMod] = await Promise.all([import(contractUrl), import(doctorUrl)])
  return {
    validateDescriptor: contractMod.validateDescriptor,
    createRuleEngine: contractMod.createRuleEngine,
    layoutRules: doctorMod.layoutRules
  }
}

/** Builds a contract-level descriptor for `layout:shell-grid` from `SHELL_GRID_REGIONS`. */
function buildShellGridDescriptor() {
  return {
    kind: 'part',
    id: 'layout.shell-grid@1',
    behavior: {
      layout: {
        direction: 'row',
        regions: SHELL_GRID_REGIONS.map((region) => ({
          name: region.name,
          landmark: region.landmark,
          label: region.label,
          ...(region.resizable === undefined ? {} : { resizable: region.resizable }),
          ...(region.collapsible === undefined ? {} : { collapsible: region.collapsible }),
          size: region.size
        }))
      }
    }
  }
}

describe('@migaia/part-layouts', () => {
  it('exposes layout part metadata contracts and editor-readable region info', () => {
    expect(regionConfig.kind).toBe('part')
    expect(shellGridConfig.kind).toBe('part')
    expect(splitterConfig.kind).toBe('part')

    /** Canonical region ids exposed on `SHELL_GRID_REGIONS` for editor grid/slot inspection. */
    const regionNames = SHELL_GRID_REGIONS.map((region) => region.name)
    expect(regionNames).toEqual([
      LayoutRegionId.header,
      LayoutRegionId.sidebar,
      LayoutRegionId.main,
      LayoutRegionId.aside,
      LayoutRegionId.footer
    ])
    /** Sidebar region specification checked for resize bounds and collapse metadata. */
    const sidebar = SHELL_GRID_REGIONS.find((region) => region.name === LayoutRegionId.sidebar)
    expect(sidebar?.resizable).toBe(true)
    expect(sidebar?.collapsible).toBe(true)
    expect(sidebar?.size.min).toBe(140)
    expect(sidebar?.size.max).toBe(420)

    /** Region part prop options match the canonical regions. */
    const regionIdSpec = regionConfig.props.regionId as { readonly options?: readonly string[] }
    expect(regionIdSpec.options).toEqual(regionNames)
  })

  it('rejects misplaced layout regions, invalid size ranges, and duplicate main layouts during validation', async () => {
    const { validateDescriptor, createRuleEngine, layoutRules } = await loadLayoutContractTools()
    /** Validated shell-grid layout descriptor derived from `SHELL_GRID_REGIONS`. */
    const shellDesc = buildShellGridDescriptor()
    expect(() => validateDescriptor(shellDesc)).not.toThrow()

    /** Minimal catalog map hosting `layout.shell-grid@1` and `box@1`. */
    const catalogMap = new Map<string, unknown>([
      ['layout.shell-grid@1', shellDesc],
      ['box@1', { kind: 'part', id: 'box@1' }]
    ])
    /** Rule engine bound to `layoutRules` and the minimal catalog. */
    const engine = createRuleEngine({
      rules: layoutRules,
      catalog: {
        get: (id: string) => catalogMap.get(id),
        majors: () => [],
        writesFor: () => []
      }
    })

    // Valid region placement produces zero layout diagnostics.
    const validIssues = engine.run('authored', {
      id: 'valid-layout',
      version: 1,
      root: {
        tag: 'layout.shell-grid@1',
        facets: {
          props: { sizes: { sidebar: 240 }, collapsed: { sidebar: false } },
          slots: {
            header: [{ tag: 'box@1' }],
            sidebar: [{ tag: 'box@1' }],
            main: [{ tag: 'box@1' }]
          }
        }
      }
    })
    expect(validIssues).toEqual([])

    // Misplaced region slot (`unknown-zone`) is rejected with `layout.region-unknown`.
    const unknownRegionIssues = engine.run('authored', {
      id: 'bad-region',
      version: 1,
      root: {
        tag: 'layout.shell-grid@1',
        facets: {
          slots: {
            'unknown-zone': [{ tag: 'box@1' }]
          }
        }
      }
    })
    expect(unknownRegionIssues.some((issue) => issue.messageKey === 'layout.region-unknown')).toBe(
      true
    )

    // Out-of-range sidebar size and non-collapsible region collapse are rejected.
    const invalidPropsIssues = engine.run('authored', {
      id: 'bad-props',
      version: 1,
      root: {
        tag: 'layout.shell-grid@1',
        facets: {
          props: { sizes: { sidebar: 999 }, collapsed: { main: true } }
        }
      }
    })
    expect(invalidPropsIssues.some((issue) => issue.messageKey === 'layout.size-range')).toBe(true)
    expect(invalidPropsIssues.some((issue) => issue.messageKey === 'layout.region-unknown')).toBe(
      true
    )

    // Two outermost shell layouts violate `layout.single-main`.
    const multiMainIssues = engine.run('authored', {
      id: 'double-main',
      version: 1,
      root: {
        tag: 'box@1',
        children: [{ tag: 'layout.shell-grid@1' }, { tag: 'layout.shell-grid@1' }]
      }
    })
    expect(multiMainIssues.some((issue) => issue.messageKey === 'layout.single-main')).toBe(true)
  })

  it('mounts shell-grid with regions and splitter, toggling collapse and cycling region focus', () => {
    /** JSDOM module constructor. */
    const { JSDOM } = workspaceRequire('jsdom') as {
      readonly JSDOM: new (
        html: string,
        opts: { readonly url: string }
      ) => {
        readonly window: Window & typeof globalThis
      }
    }
    /** Isolated DOM instance for mounting layout parts. */
    const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
      url: 'http://localhost/'
    })
    /** Previous globals restored after unmount. */
    const prev = {
      window: globalThis.window,
      document: globalThis.document,
      HTMLElement: globalThis.HTMLElement,
      localStorage: globalThis.localStorage,
      actEnv: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
    }
    Object.assign(globalThis, {
      window: dom.window,
      document: dom.window.document,
      HTMLElement: dom.window.HTMLElement,
      localStorage: dom.window.localStorage,
      IS_REACT_ACT_ENVIRONMENT: true
    })
    /** Root mount container. */
    const container = dom.window.document.getElementById('root') as HTMLDivElement
    /** React root instance. */
    const root = createRoot(container)
    try {
      act(() => {
        root.render(
          createElement(
            LayoutShellGrid,
            { layoutId: 'accept-test', defaultSidebarWidth: 260 },
            createElement(LayoutRegion, { regionId: 'sidebar', title: 'Nav', collapsible: true }),
            createElement(LayoutSplitter, { regionId: 'sidebar' }),
            createElement(LayoutRegion, { regionId: 'main', title: 'Workspace' })
          )
        )
      })
      /** Rendered shell grid root. */
      const shell = container.querySelector('[data-testid="layout-shell-grid"]') as HTMLElement
      expect(shell.getAttribute('data-sidebar-width')).toBe('260')
      expect(shell.getAttribute('data-sidebar-collapsed')).toBe('false')

      /** Cycle focus button moves focus across registered regions. */
      const focusBtn = container.querySelector(
        '[data-testid="layout-focus-region-btn"]'
      ) as HTMLButtonElement
      act(() => {
        focusBtn.click()
      })
      expect(shell.getAttribute('data-focused-region')).toBe('sidebar')
      act(() => {
        focusBtn.click()
      })
      expect(shell.getAttribute('data-focused-region')).toBe('main')

      /** Collapse button hides the sidebar region. */
      const collapseBtn = container.querySelector(
        '[data-testid="layout-collapse-btn"]'
      ) as HTMLButtonElement
      act(() => {
        collapseBtn.click()
      })
      expect(shell.getAttribute('data-sidebar-collapsed')).toBe('true')
    } finally {
      act(() => {
        root.unmount()
      })
      dom.window.close()
      Object.assign(globalThis, {
        window: prev.window,
        document: prev.document,
        HTMLElement: prev.HTMLElement,
        localStorage: prev.localStorage,
        IS_REACT_ACT_ENVIRONMENT: prev.actEnv
      })
    }
  })
})
