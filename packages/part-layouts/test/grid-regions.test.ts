/**
 * Grid layout region parts (Addendum 39 §2b, reviewer-owned; do not edit): the layout plugin
 * declares `layout:grid`, `layout:card-region`, `layout:native-region` and `layout:scale-region`
 * with typed props; grid, card and native render static markup (no inline style, no script); the
 * scale region is a keyboard- and pointer-operable separator with min/max clamping and a size
 * remembered per storage key. Components are imported from the package barrel.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { act, createElement, type ComponentType } from 'react'
import { createRoot } from 'react-dom/client'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it } from 'vitest'
import { catalogParts, scanProject } from '@migaia/part-host'
import * as layouts from '../src/index.ts'

/** Workspace require that loads JSDOM the same way the existing layout tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Temp project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Looks up a region component exported by the package barrel. */
function component(name: string): ComponentType<Record<string, unknown>> {
  const found = (layouts as Record<string, unknown>)[name]
  expect(typeof found, `${name} exported from @migaia/part-layouts`).toBe('function')
  return found as ComponentType<Record<string, unknown>>
}

/** Globals swapped while a JSDOM window is mounted. */
type ISavedGlobals = Record<
  'window' | 'document' | 'HTMLElement' | 'localStorage' | 'actEnv',
  unknown
>

/** Installs a JSDOM window as the global DOM and returns it with the previous globals. */
function mountDom(): { dom: { window: Window & typeof globalThis }; saved: ISavedGlobals } {
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => {
      readonly window: Window & typeof globalThis
    }
  }
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  const g = globalThis as Record<string, unknown>
  const saved: ISavedGlobals = {
    window: g.window,
    document: g.document,
    HTMLElement: g.HTMLElement,
    localStorage: g.localStorage,
    actEnv: g.IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    localStorage: dom.window.localStorage,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  return { dom, saved }
}

/** Restores the globals saved by `mountDom`. */
function unmountDom(dom: { window: Window }, saved: ISavedGlobals): void {
  dom.window.close()
  Object.assign(globalThis, {
    window: saved.window,
    document: saved.document,
    HTMLElement: saved.HTMLElement,
    localStorage: saved.localStorage,
    IS_REACT_ACT_ENVIRONMENT: saved.actEnv
  })
}

/** Renders a scale region into `container` and returns its separator. */
function renderScale(
  container: HTMLElement,
  root: ReturnType<typeof createRoot>,
  props: Record<string, unknown>
): HTMLElement {
  act(() => {
    root.render(createElement(component('LayoutScaleRegion'), props, 'body'))
  })
  const sep = container.querySelector('[role="separator"]') as HTMLElement | null
  expect(sep, 'scale region renders a separator').not.toBeNull()
  return sep as HTMLElement
}

/** Presses `key` on `el` inside act. */
function press(el: HTMLElement, key: string): void {
  act(() => {
    el.dispatchEvent(
      new el.ownerDocument.defaultView!.KeyboardEvent('keydown', { key, bubbles: true })
    )
  })
}

describe('grid layout region parts', () => {
  it('declares the four region parts with typed props in the plugin catalog', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'part-layouts-grid-'))
    tempDirs.push(dir)
    mkdirSync(join(dir, 'pages'), { recursive: true })
    writeFileSync(join(dir, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'grid' }))
    writeFileSync(
      join(dir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout'] })\n`
    )
    const project = await scanProject(dir)
    const items = JSON.stringify(catalogParts(project, { origin: 'plugin', limit: 500 }))
    for (const id of [
      'layout:grid',
      'layout:card-region',
      'layout:native-region',
      'layout:scale-region'
    ])
      expect(items, id).toContain(`part:${id}`)
    const scale = JSON.stringify(
      (catalogParts(project, { origin: 'plugin', limit: 500 }).items as unknown[]).find((p) =>
        JSON.stringify(p).includes('part:layout:scale-region')
      )
    )
    for (const prop of [
      'axis',
      'minWidth',
      'minHeight',
      'maxWidth',
      'maxHeight',
      'step',
      'storageKey'
    ])
      expect(scale, prop).toContain(`"${prop}"`)
    expect(scale).toMatch(/"axis"[\s\S]*?"x"[\s\S]*?"y"/)
  })

  it('renders grid, card and native regions as static markup without inline style', () => {
    const grid = renderToStaticMarkup(
      createElement(component('LayoutGrid'), { className: 'grid grid-cols-12 gap-4' }, 'x')
    )
    const card = renderToStaticMarkup(
      createElement(component('LayoutCardRegion'), { 'aria-label': '主内容' }, 'x')
    )
    const native = renderToStaticMarkup(
      createElement(component('LayoutNativeRegion'), { 'aria-label': '日志' }, 'x')
    )
    for (const html of [grid, card, native]) expect(html).not.toMatch(/\sstyle=/)
    expect(grid).toMatch(/class="[^"]*grid-cols-12/)
    // Card: a labelled landmark with the theme's card surface.
    expect(card).toMatch(/^<section[^>]*aria-label="主内容"/)
    for (const token of ['bg-card', 'border'])
      expect(card, token).toMatch(new RegExp(`class="[^"]*\\b${token}\\b`))
    expect(card).toMatch(/class="[^"]*\brounded-[\w[\]-]+/)
    expect(card).toMatch(/class="[^"]*\bshadow(?:-[\w[\]-]+)?\b/)
    // Native: a labelled plain section without the card surface.
    expect(native).toMatch(/^<section[^>]*aria-label="日志"/)
    expect(native).not.toMatch(/\bbg-card\b/)
  })

  it('resizes an x-axis scale region by keyboard, clamped to min and max', () => {
    const { dom, saved } = mountDom()
    const container = dom.window.document.getElementById('root') as HTMLElement
    const root = createRoot(container)
    try {
      const sep = renderScale(container, root, {
        axis: 'x',
        minWidth: 200,
        maxWidth: 600,
        step: 10,
        defaultSize: 300,
        storageKey: 'layout:ops-board/ops-side',
        'aria-label': '侧栏'
      })
      expect(sep.getAttribute('aria-orientation')).toBe('vertical')
      expect(sep.getAttribute('aria-label') ?? '').toContain('侧栏')
      expect(sep.getAttribute('tabindex')).toBe('0')
      expect(sep.getAttribute('aria-valuemin')).toBe('200')
      expect(sep.getAttribute('aria-valuemax')).toBe('600')
      expect(sep.getAttribute('aria-valuenow')).toBe('300')
      press(sep, 'ArrowRight')
      expect(sep.getAttribute('aria-valuenow')).toBe('310')
      press(sep, 'ArrowLeft')
      press(sep, 'ArrowLeft')
      expect(sep.getAttribute('aria-valuenow')).toBe('290')
      press(sep, 'Home')
      expect(sep.getAttribute('aria-valuenow')).toBe('200')
      press(sep, 'ArrowLeft')
      expect(sep.getAttribute('aria-valuenow')).toBe('200')
      press(sep, 'End')
      expect(sep.getAttribute('aria-valuenow')).toBe('600')
    } finally {
      act(() => root.unmount())
      unmountDom(dom, saved)
    }
  })

  it('resizes a y-axis scale region with the vertical arrow keys and by pointer drag', () => {
    const { dom, saved } = mountDom()
    const container = dom.window.document.getElementById('root') as HTMLElement
    const root = createRoot(container)
    try {
      const sep = renderScale(container, root, {
        axis: 'y',
        minHeight: 160,
        maxHeight: 480,
        step: 20,
        defaultSize: 240,
        storageKey: 'layout:ops-board/ops-log',
        'aria-label': '日志'
      })
      expect(sep.getAttribute('aria-orientation')).toBe('horizontal')
      press(sep, 'ArrowDown')
      expect(sep.getAttribute('aria-valuenow')).toBe('260')
      press(sep, 'ArrowUp')
      expect(sep.getAttribute('aria-valuenow')).toBe('240')
      const win = dom.window
      act(() => {
        sep.dispatchEvent(
          new win.MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 100 })
        )
      })
      act(() => {
        win.dispatchEvent(
          new win.MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: 160 })
        )
      })
      act(() => {
        win.dispatchEvent(
          new win.MouseEvent('pointerup', { bubbles: true, clientX: 0, clientY: 160 })
        )
      })
      expect(sep.getAttribute('aria-valuenow')).toBe('300')
      act(() => {
        sep.dispatchEvent(
          new win.MouseEvent('pointerdown', { bubbles: true, clientX: 0, clientY: 300 })
        )
      })
      act(() => {
        win.dispatchEvent(
          new win.MouseEvent('pointermove', { bubbles: true, clientX: 0, clientY: -900 })
        )
      })
      act(() => {
        win.dispatchEvent(
          new win.MouseEvent('pointerup', { bubbles: true, clientX: 0, clientY: -900 })
        )
      })
      expect(sep.getAttribute('aria-valuenow')).toBe('160')
    } finally {
      act(() => root.unmount())
      unmountDom(dom, saved)
    }
  })

  it('remembers the size per storage key and restores it on mount', () => {
    const { dom, saved } = mountDom()
    const container = dom.window.document.getElementById('root') as HTMLElement
    let root = createRoot(container)
    try {
      const props = { axis: 'x', minWidth: 200, maxWidth: 600, step: 10, defaultSize: 300 }
      const side = renderScale(container, root, {
        ...props,
        storageKey: 'layout:ops-board/ops-side'
      })
      press(side, 'ArrowRight')
      press(side, 'ArrowRight')
      act(() => root.unmount())
      root = createRoot(container)
      const again = renderScale(container, root, {
        ...props,
        storageKey: 'layout:ops-board/ops-side'
      })
      expect(again.getAttribute('aria-valuenow')).toBe('320')
      act(() => root.unmount())
      root = createRoot(container)
      const other = renderScale(container, root, {
        ...props,
        storageKey: 'layout:ops-board/ops-aux'
      })
      expect(other.getAttribute('aria-valuenow')).toBe('300')
    } finally {
      act(() => root.unmount())
      unmountDom(dom, saved)
    }
  })
})
