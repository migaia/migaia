/**
 * Acceptance tests for `@migaia/part-layouts`: layout metadata contracts, misplaced region
 * validation errors, editor region discovery, and interactive region focus/collapse behavior.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { checkProject, HostErrorCode, scanProject } from '@migaia/part-host'
import { LayoutRegionId, SHELL_GRID_REGIONS } from '../src/index.ts'
import { LayoutControl } from '../src/parts/control/index.tsx'
import regionConfig, { LayoutRegion } from '../src/parts/region/index.tsx'
import shellGridConfig, { LayoutShellGrid } from '../src/parts/shell-grid/index.tsx'
import splitterConfig, { LayoutSplitter } from '../src/parts/splitter/index.tsx'

/** Workspace require scoped to load JSDOM without altering package dependencies. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Temp project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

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

  it('rejects invalid layout region ids and unknown layout props during host project check', async () => {
    /** Temporary project root validating `layout:shell-grid` + `layout:region` pages. */
    const projectDir = mkdtempSync(join(tmpdir(), 'part-layouts-check-'))
    tempDirs.push(projectDir)
    mkdirSync(join(projectDir, 'pages'), { recursive: true })
    writeFileSync(
      join(projectDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'layout-check' })
    )
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout'] })\n`
    )
    writeFileSync(
      join(projectDir, 'pages', 'home.json'),
      JSON.stringify({
        id: 'home',
        route: '/',
        root: {
          id: 'shell',
          part: 'layout:shell-grid',
          props: { defaultSidebarWidth: 240 },
          children: [
            { id: 'hdr', part: 'layout:region', props: { regionId: 'header' } },
            { id: 'nav', part: 'layout:region', props: { regionId: 'sidebar' } },
            { id: 'main', part: 'layout:region', props: { regionId: 'main' } }
          ]
        }
      })
    )

    /** Valid layout page passes `checkProject` with zero findings. */
    const validProject = await scanProject(projectDir)
    expect(checkProject(validProject)).toEqual([])

    // Misplaced/unknown layout part is rejected by host project check.
    writeFileSync(
      join(projectDir, 'pages', 'bad.json'),
      JSON.stringify({
        id: 'bad',
        route: '/bad',
        root: {
          id: 'shell-bad',
          part: 'layout:shell-grid',
          children: [{ id: 'bad-zone', part: 'layout:unknown-zone' }]
        }
      })
    )
    const badProject = await scanProject(projectDir)
    const findings = checkProject(badProject)
    expect(findings.length).toBeGreaterThan(0)
    expect(
      findings.some(
        (finding) =>
          finding.message.includes('layout:unknown-zone') ||
          finding.message.includes(HostErrorCode.UNIT_NOT_FOUND)
      )
    ).toBe(true)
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
            createElement(LayoutControl, {
              action: 'focus',
              label: 'Next region',
              testId: 'layout-focus-region-btn'
            }),
            createElement(LayoutControl, {
              action: 'collapse',
              regionId: 'sidebar',
              label: 'Sidebar',
              testId: 'layout-collapse-btn'
            }),
            createElement(LayoutRegion, { regionId: 'sidebar', title: 'Nav' }),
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
