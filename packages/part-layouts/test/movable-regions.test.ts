/**
 * Movable layout regions (region kinds 4 and 5). `layout:drag-region` trades grid cells with
 * another movable region of the same grid: arrow keys on its move handle trade with the previous or
 * next region in reading order, and a pointer drag from the handle onto another region trades with
 * that one. Only the generated cell classes change hands, never an inline style. The cells each
 * region holds are remembered per grid (`storageKey` without its last segment) and a `move` event
 * reports each trade. `layout:drag-scale-region` moves the same way and also resizes itself with
 * the separator of a scale region (own size only, remembered per `storageKey`).
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import { catalogParts, scanProject } from '@migaia/part-host'
import * as layouts from '../src/index.ts'
import dragRegionPart from '../src/parts/drag-region/index.tsx'
import dragScaleRegionPart from '../src/parts/drag-scale-region/index.tsx'
import { mountDom, unmountDom, type IMountedDom } from './helpers/jsdom.ts'

/** Temp project directories removed after each test. */
const tempDirs: string[] = []

afterEach(() => {
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true })
})

/** Generated cell classes of the three test regions, with the shared narrow-screen reset. */
const CELLS: Readonly<Record<string, string>> = {
  a: 'col-start-1 col-span-4 row-start-1 row-span-2 max-md:col-start-auto',
  b: 'col-start-5 col-span-4 row-start-1 row-span-2 max-md:col-start-auto',
  c: 'col-start-9 col-span-4 row-start-1 row-span-2 max-md:col-start-auto'
}

/** Looks up a component exported by the package barrel. */
function component(name: string): ComponentType<Record<string, unknown>> {
  const found = (layouts as Record<string, unknown>)[name]
  expect(typeof found, `${name} exported from @migaia/part-layouts`).toBe('function')
  return found as ComponentType<Record<string, unknown>>
}

/** Renders a grid of drag regions `a`, `b`, `c` under grid key `group`, reporting moves to `moves`. */
function renderBoard(root: Root, group: string, moves: unknown[]): void {
  /** Region elements. */
  const regions = ['a', 'b', 'c'].map((id) =>
    createElement(
      component('LayoutDragRegion'),
      {
        key: id,
        storageKey: `${group}/${id}`,
        className: `${CELLS[id]} p-2`,
        'aria-label': `区块${id}`,
        moveLabel: '移动',
        onMove: (detail: unknown) => moves.push(detail)
      },
      id
    )
  )
  act(() => {
    root.render(createElement(component('LayoutGrid'), { className: 'grid grid-cols-12' }, regions))
  })
}

/** Region section labelled `区块<id>`. */
function section(dom: IMountedDom, id: string): HTMLElement {
  /** Labelled section. */
  const found = dom.window.document.querySelector(`section[aria-label="区块${id}"]`)
  expect(found, `region ${id}`).not.toBeNull()
  return found as HTMLElement
}

/** Move handle of region `id`. */
function handle(dom: IMountedDom, id: string): HTMLElement {
  /** First button of the region. */
  const found = section(dom, id).querySelector('button')
  expect(found, `move handle of ${id}`).not.toBeNull()
  return found as HTMLElement
}

/** Start column class each region holds now, as `id=col-start-N`. */
function starts(dom: IMountedDom): string[] {
  return ['a', 'b', 'c'].map(
    (id) => `${id}=${/(?:^|\s)(col-start-\d+)/.exec(section(dom, id).className)?.[1] ?? ''}`
  )
}

/** Presses `key` on `el` inside act. */
function press(dom: IMountedDom, el: HTMLElement, key: string): void {
  act(() => {
    el.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key, bubbles: true }))
  })
}

/** Dispatches pointer event `type` on `target` inside act. */
function pointer(dom: IMountedDom, target: EventTarget, type: string): void {
  act(() => {
    target.dispatchEvent(new dom.window.MouseEvent(type, { bubbles: true, clientX: 0, clientY: 0 }))
  })
}

describe('movable layout regions', () => {
  it('declares both movable region parts with typed props in the plugin catalog', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'part-layouts-movable-'))
    tempDirs.push(dir)
    mkdirSync(join(dir, 'pages'), { recursive: true })
    writeFileSync(join(dir, 'part.project.json'), JSON.stringify({ org: 'acme', project: 'mv' }))
    writeFileSync(
      join(dir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ['layout'] })\n`
    )
    /** Plugin parts as JSON. */
    const items = JSON.stringify(
      catalogParts(await scanProject(dir), { origin: 'plugin', limit: 500 })
    )
    expect(items).toContain('part:layout:drag-region')
    expect(items).toContain('part:layout:drag-scale-region')
    for (const part of [dragRegionPart, dragScaleRegionPart]) {
      /** Part definition fields under test. */
      const config = part as unknown as {
        readonly movableRegion?: boolean
        readonly props: Record<string, unknown>
        readonly events: readonly string[]
      }
      expect(config.movableRegion).toBe(true)
      expect(Object.keys(config.props)).toEqual(
        expect.arrayContaining(['storageKey', 'moveLabel', 'className'])
      )
      expect(config.events).toContain('move')
    }
    /** Props of the drag-scale region. */
    const scaleProps = (dragScaleRegionPart as unknown as { readonly props: object }).props
    expect(Object.keys(scaleProps)).toEqual(
      expect.arrayContaining(['axis', 'minWidth', 'minHeight', 'maxWidth', 'maxHeight', 'step'])
    )
  })

  it('trades cells by keyboard and by pointer, reports each move and remembers the cells', () => {
    const dom = mountDom()
    const container = dom.window.document.getElementById('root') as HTMLElement
    let root = createRoot(container)
    /** Move details reported by the regions. */
    const moves: unknown[] = []
    try {
      renderBoard(root, 'layout:ops', moves)
      expect(handle(dom, 'a').getAttribute('aria-label')).toBe('移动 区块a')
      expect(starts(dom)).toEqual(['a=col-start-1', 'b=col-start-5', 'c=col-start-9'])
      press(dom, handle(dom, 'a'), 'ArrowRight')
      expect(starts(dom)).toEqual(['a=col-start-5', 'b=col-start-1', 'c=col-start-9'])
      expect(section(dom, 'a').className).toContain('p-2')
      expect(section(dom, 'a').className).toContain('row-span-2')
      expect(moves).toEqual([
        { regionId: 'layout:ops/a', cell: 'b' },
        { regionId: 'layout:ops/b', cell: 'a' }
      ])
      press(dom, handle(dom, 'b'), 'ArrowLeft')
      expect(starts(dom)).toEqual(['a=col-start-5', 'b=col-start-1', 'c=col-start-9'])
      // Pointer: press c's handle, pass over a, release anywhere.
      pointer(dom, handle(dom, 'c'), 'pointerdown')
      pointer(dom, section(dom, 'a'), 'pointerover')
      pointer(dom, dom.window, 'pointerup')
      expect(starts(dom)).toEqual(['a=col-start-9', 'b=col-start-1', 'c=col-start-5'])
      // Released after leaving the region it passed over: no trade.
      pointer(dom, handle(dom, 'b'), 'pointerdown')
      pointer(dom, section(dom, 'c'), 'pointerover')
      act(() => {
        section(dom, 'c').dispatchEvent(
          new dom.window.MouseEvent('pointerout', {
            bubbles: true,
            relatedTarget: section(dom, 'c').parentElement
          })
        )
      })
      pointer(dom, dom.window, 'pointerup')
      expect(starts(dom)).toEqual(['a=col-start-9', 'b=col-start-1', 'c=col-start-5'])
      for (const id of ['a', 'b', 'c']) expect(section(dom, id).hasAttribute('style')).toBe(false)
      act(() => root.unmount())
      root = createRoot(container)
      renderBoard(root, 'layout:ops', [])
      expect(starts(dom)).toEqual(['a=col-start-9', 'b=col-start-1', 'c=col-start-5'])
      act(() => root.unmount())
      root = createRoot(container)
      renderBoard(root, 'layout:other', [])
      expect(starts(dom)).toEqual(['a=col-start-1', 'b=col-start-5', 'c=col-start-9'])
    } finally {
      act(() => root.unmount())
      unmountDom(dom)
    }
  })

  it('resizes a drag-scale region with its separator and moves it with its handle', () => {
    const dom = mountDom()
    const container = dom.window.document.getElementById('root') as HTMLElement
    let root = createRoot(container)
    /** Props shared by the two mounts of the region. */
    const props = {
      axis: 'x',
      minWidth: 200,
      maxWidth: 600,
      step: 10,
      defaultSize: 300,
      storageKey: 'layout:ops/side',
      className: CELLS.a,
      'aria-label': '侧栏'
    }
    try {
      act(() => {
        root.render(createElement(component('LayoutDragScaleRegion'), props, 'body'))
      })
      /** Separator of the region. */
      const sep = container.querySelector('[role="separator"]') as HTMLElement
      expect(sep.getAttribute('tabindex')).toBe('0')
      expect(sep.getAttribute('aria-orientation')).toBe('vertical')
      expect(sep.getAttribute('aria-label') ?? '').toContain('侧栏')
      expect(sep.getAttribute('aria-valuemin')).toBe('200')
      expect(sep.getAttribute('aria-valuemax')).toBe('600')
      expect(sep.getAttribute('aria-valuenow')).toBe('300')
      press(dom, sep, 'ArrowRight')
      expect(sep.getAttribute('aria-valuenow')).toBe('310')
      press(dom, sep, 'Home')
      expect(sep.getAttribute('aria-valuenow')).toBe('200')
      press(dom, sep, 'End')
      expect(sep.getAttribute('aria-valuenow')).toBe('600')
      press(dom, sep, 'ArrowLeft')
      /** Region section. */
      const region = container.querySelector('section') as HTMLElement
      expect(region.getAttribute('style')).toBe('width: 590px;')
      expect(region.querySelector('button')?.getAttribute('aria-label')).toBe('Move 侧栏')
      act(() => root.unmount())
      root = createRoot(container)
      act(() => {
        root.render(createElement(component('LayoutDragScaleRegion'), props, 'body'))
      })
      expect(container.querySelector('[role="separator"]')?.getAttribute('aria-valuenow')).toBe(
        '590'
      )
    } finally {
      act(() => root.unmount())
      unmountDom(dom)
    }
  })
})
