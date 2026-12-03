/**
 * Layout chrome lives in metadata. `layout:shell-grid` renders only its controller, keyboard focus
 * cycling and the drawer backdrop; `layout:region` renders only its landmark. A toolbar or a region
 * header is a metadata node, and each control in it is a `layout:control` leaf: one button that
 * runs one controller action and shows the label metadata gives it.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { LayoutControl } from '../src/parts/control/index.tsx'
import { LayoutRegion } from '../src/parts/region/index.tsx'
import { LayoutShellGrid } from '../src/parts/shell-grid/index.tsx'

/** Workspace require that loads JSDOM the way the other layout DOM tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** JSDOM constructor. */
const { JSDOM } = workspaceRequire('jsdom') as {
  readonly JSDOM: new (
    html: string,
    opts: { readonly url: string }
  ) => { readonly window: Window & typeof globalThis }
}

/** One mounted tree with the globals it replaced. */
type IMounted = {
  readonly window: Window & typeof globalThis
  readonly root: Root
  readonly container: HTMLElement
  readonly previous: Record<string, unknown>
}

/** Trees mounted by the current test, unmounted after it. */
const mounted: IMounted[] = []

afterEach(() => {
  for (const tree of mounted.splice(0)) {
    act(() => {
      tree.root.unmount()
    })
    tree.window.close()
    Object.assign(globalThis, tree.previous)
  }
})

/** Mounts `node` in a fresh JSDOM document and returns its container. */
function mount(node: ReactNode): HTMLElement {
  /** Fresh DOM. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  /** Globals replaced while the tree is mounted. */
  const previous = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    localStorage: globalThis.localStorage,
    IS_REACT_ACT_ENVIRONMENT: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Mount container. */
  const container = dom.window.document.getElementById('root') as HTMLElement
  /** React root. */
  const root = createRoot(container)
  act(() => {
    root.render(node)
  })
  mounted.push({ window: dom.window, root, container, previous })
  return container
}

/** Clicks the element with `data-testid` `testId` inside `container`. */
function click(container: HTMLElement, testId: string): void {
  act(() => {
    ;(container.querySelector(`[data-testid="${testId}"]`) as HTMLElement).click()
  })
}

/** Shell grid attribute `name`. */
function shellAttr(container: HTMLElement, name: string): string | null {
  return (container.querySelector('[data-testid="layout-shell-grid"]') as HTMLElement).getAttribute(
    name
  )
}

describe('layout:control', () => {
  it('collapses the region it names and reports the state on aria-pressed', () => {
    const container = mount(
      createElement(
        LayoutShellGrid,
        { layoutId: 'control-collapse' },
        createElement(LayoutControl, {
          action: 'collapse',
          regionId: 'sidebar',
          label: 'Sidebar',
          testId: 'toggle'
        }),
        createElement(LayoutRegion, { regionId: 'sidebar' })
      )
    )
    /** The control button. */
    const button = container.querySelector('[data-testid="toggle"]') as HTMLButtonElement
    expect(button.textContent).toBe('Sidebar')
    expect(button.getAttribute('aria-pressed')).toBe('false')
    click(container, 'toggle')
    expect(shellAttr(container, 'data-sidebar-collapsed')).toBe('true')
    expect(button.getAttribute('aria-pressed')).toBe('true')
  })

  it('opens the drawer', () => {
    const container = mount(
      createElement(
        LayoutShellGrid,
        { layoutId: 'control-drawer', drawerMode: true },
        createElement(LayoutControl, { action: 'drawer', label: 'Menu', testId: 'drawer' })
      )
    )
    click(container, 'drawer')
    expect(shellAttr(container, 'data-drawer-open')).toBe('true')
    expect(container.querySelector('[data-testid="drawer"]')?.getAttribute('aria-pressed')).toBe(
      'true'
    )
  })

  it('moves focus to the next region', () => {
    const container = mount(
      createElement(
        LayoutShellGrid,
        { layoutId: 'control-focus' },
        createElement(LayoutControl, { action: 'focus', label: 'Next', testId: 'next' }),
        createElement(LayoutRegion, { regionId: 'sidebar' }),
        createElement(LayoutRegion, { regionId: 'main' })
      )
    )
    click(container, 'next')
    expect(shellAttr(container, 'data-focused-region')).toBe('sidebar')
    expect(container.querySelector('[data-testid="next"]')?.hasAttribute('aria-pressed')).toBe(
      false
    )
  })
})

describe('layout chrome in metadata', () => {
  it('a shell grid renders no toolbar and no text of its own', () => {
    /** Markup of an empty shell grid. */
    const markup = renderToStaticMarkup(createElement(LayoutShellGrid, { layoutId: 'bare' }))
    expect(markup).not.toContain('role="toolbar"')
    expect(markup.replace(/<[^>]*>/g, '')).toBe('')
  })

  it('a region names its landmark from title and renders no header of its own', () => {
    /** Markup of a titled sidebar region. */
    const markup = renderToStaticMarkup(
      createElement(LayoutRegion, { regionId: 'sidebar', title: 'Nav' })
    )
    expect(markup).toContain('aria-label="Nav"')
    expect(markup).not.toContain('<h3')
    expect(markup).not.toContain('<button')
    expect(markup.replace(/<[^>]*>/g, '')).toBe('')
  })
})
