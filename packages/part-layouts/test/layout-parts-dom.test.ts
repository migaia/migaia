/**
 * Layout parts mounted in a DOM: the controller hooks outside and inside a shell grid, the drawer
 * backdrop that closes the drawer, the splitter's keyboard resize, and a drag-scale region becoming
 * (and ceasing to be) the drop target of a handle drag.
 */
import { act, createElement, type ReactNode } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it } from 'vitest'
import {
  LAYOUT_ERROR_SOURCE,
  LayoutDragScaleRegion,
  LayoutErrorCode,
  LayoutGrid,
  useLayoutController,
  useLayoutSnapshot
} from '../src/index.ts'
import { LayoutRegion } from '../src/parts/region/index.tsx'
import { LayoutShellGrid } from '../src/parts/shell-grid/index.tsx'
import { LayoutSplitter } from '../src/parts/splitter/index.tsx'
import { mountDom, unmountDom, type IMountedDom } from './helpers/jsdom.ts'

/** A mounted window with its React root. */
type IMounted = { readonly dom: IMountedDom; readonly root: Root; readonly container: HTMLElement }

/** Mounted windows of the current test, unmounted after it. */
const mounted: IMounted[] = []

afterEach(() => {
  for (const entry of mounted.splice(0)) {
    act(() => entry.root.unmount())
    unmountDom(entry.dom)
  }
})

/** Mounts a JSDOM window with a React root on `#root`. */
function mount(): IMounted {
  /** Mounted window. */
  const dom = mountDom()
  /** Mount container. */
  const container = dom.window.document.getElementById('root') as HTMLElement
  /** Entry kept for cleanup. */
  const entry: IMounted = { dom, root: createRoot(container), container }
  mounted.push(entry)
  return entry
}

/** Renders `node` into the root of `entry`. */
function render(entry: IMounted, node: ReactNode): void {
  act(() => {
    entry.root.render(node)
  })
}

/** Renders the layout id of the controller it requires. */
function ControllerProbe() {
  return createElement('output', null, useLayoutController().getSnapshot().layoutId)
}

/** Renders whether a snapshot exists for a missing controller. */
function DetachedSnapshotProbe() {
  return createElement('output', null, useLayoutSnapshot(undefined) === undefined ? 'none' : 'some')
}

/** Element matching `selector` inside `entry`, failing the test when absent. */
function query(entry: IMounted, selector: string): HTMLElement {
  /** Matching element. */
  const found = entry.container.querySelector(selector)
  expect(found, selector).not.toBeNull()
  return found as HTMLElement
}

describe('layout parts in a DOM', () => {
  it('throws a coded CONTEXT_MISSING error from useLayoutController outside a shell grid', () => {
    /** Mounted window. */
    const entry = mount()
    /** Error thrown while rendering. */
    let thrown: unknown
    try {
      render(entry, createElement(ControllerProbe))
    } catch (error) {
      thrown = error
    }
    expect(thrown).toMatchObject({
      source: LAYOUT_ERROR_SOURCE,
      code: LayoutErrorCode.CONTEXT_MISSING
    })
  })

  it('resolves the controller inside a shell grid and no snapshot without one', () => {
    /** Mounted window. */
    const entry = mount()
    render(
      entry,
      createElement(
        LayoutShellGrid,
        { layoutId: 'probe' },
        createElement(ControllerProbe),
        createElement(DetachedSnapshotProbe)
      )
    )
    expect(
      [...entry.container.querySelectorAll('output')].map((output) => output.textContent)
    ).toEqual(['probe', 'none'])
  })

  it('closes an open drawer when its backdrop is clicked', () => {
    /** Mounted window. */
    const entry = mount()
    entry.dom.window.localStorage.setItem(
      'partom:layout:drawer',
      JSON.stringify({ drawerOpen: true })
    )
    render(
      entry,
      createElement(
        LayoutShellGrid,
        { layoutId: 'drawer', drawerMode: true },
        createElement(LayoutRegion, { regionId: 'sidebar' }, 'nav')
      )
    )
    /** Shell grid element. */
    const shell = query(entry, '[data-testid="layout-shell-grid"]')
    expect(shell.getAttribute('data-drawer-open')).toBe('true')
    act(() => {
      query(entry, '[data-testid="layout-drawer-backdrop"]').click()
    })
    expect(shell.getAttribute('data-drawer-open')).toBe('false')
    expect(entry.container.querySelector('[data-testid="layout-drawer-backdrop"]')).toBeNull()
  })

  it('resizes the sidebar from the splitter keyboard and reports the width', () => {
    /** Mounted window. */
    const entry = mount()
    /** Reported widths. */
    const widths: number[] = []
    render(
      entry,
      createElement(
        LayoutShellGrid,
        { layoutId: 'keys' },
        createElement(LayoutSplitter, {
          step: 15,
          onResize: (detail: { readonly width: number }) => widths.push(detail.width)
        })
      )
    )
    /** Splitter separator. */
    const separator = query(entry, '[role="separator"]')
    act(() => {
      separator.dispatchEvent(
        new entry.dom.window.KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true })
      )
    })
    expect(widths).toEqual([255])
    expect(separator.getAttribute('data-width')).toBe('255')
  })

  it('makes a drag-scale region the drop target on pointer over and drops it on pointer leave', () => {
    /** Mounted window. */
    const entry = mount()
    /** Window of the test. */
    const win = entry.dom.window
    /** Reported moves. */
    const moves: unknown[] = []
    /** Region elements of the grid. */
    const regions = ['a', 'b'].map((id) =>
      createElement(
        LayoutDragScaleRegion,
        {
          key: id,
          storageKey: `dom-scale/${id}`,
          className: `col-start-${id === 'a' ? 1 : 7} col-span-6`,
          'aria-label': id,
          onMove: (detail: unknown) => moves.push(detail)
        },
        id
      )
    )
    render(entry, createElement(LayoutGrid, { className: 'grid grid-cols-12' }, regions))
    /** Move handle of region `a`. */
    const handle = query(entry, 'section[aria-label="a"] button')
    /** Region `b`. */
    const regionB = query(entry, 'section[aria-label="b"]')
    act(() => {
      handle.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      regionB.dispatchEvent(
        new win.MouseEvent('pointerover', { bubbles: true, relatedTarget: win.document.body })
      )
      regionB.dispatchEvent(
        new win.MouseEvent('pointerout', { bubbles: true, relatedTarget: win.document.body })
      )
      win.dispatchEvent(new win.MouseEvent('pointerup'))
    })
    expect(moves).toEqual([])
    act(() => {
      handle.dispatchEvent(new win.MouseEvent('pointerdown', { bubbles: true, button: 0 }))
      regionB.dispatchEvent(
        new win.MouseEvent('pointerover', { bubbles: true, relatedTarget: win.document.body })
      )
      win.dispatchEvent(new win.MouseEvent('pointerup'))
    })
    expect(moves).toEqual([
      { regionId: 'dom-scale/a', cell: 'b' },
      { regionId: 'dom-scale/b', cell: 'a' }
    ])
    expect(query(entry, 'section[aria-label="a"]').className).toContain('col-start-7')
  })
})
