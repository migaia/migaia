/**
 * Layout persistence and `LayoutController` state: what is read back from browser storage (and what
 * is rejected), how storage failures are reported instead of thrown, and how the controller sizes,
 * collapses, opens the drawer and cycles focus across registered regions.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { onRuntimeError } from '@migaia/part-runtime'
import {
  createLayoutController,
  createLayoutError,
  LAYOUT_ERROR_SOURCE,
  LayoutErrorCode,
  storageKeyForLayout
} from '../src/index.ts'
import { clampPixelWidth, readPersistedLayout, writePersistedLayout } from '../src/storage.ts'
import { mountDom, unmountDom, type IMountedDom } from './helpers/jsdom.ts'

/** Coded error shape reported by the layout storage helpers. */
type IReported = Error & { readonly source?: string; readonly code?: string }

/** JSDOM windows mounted by a test, unmounted after it. */
const mounted: IMountedDom[] = []

/** The `window` global replaced by `withWindow`, held until it is restored. */
let savedWindow: { readonly value: unknown } | undefined

afterEach(() => {
  restoreGlobalWindow()
  for (const dom of mounted.splice(0)) unmountDom(dom)
})

/** Mounts a JSDOM window for the current test. */
function useDom(): IMountedDom {
  /** Mounted window. */
  const dom = mountDom()
  mounted.push(dom)
  return dom
}

/** Replaces the global `window` with `fake` until `restoreGlobalWindow` runs. */
function withWindow(fake: unknown): void {
  /** Writable view of the globals. */
  const g = globalThis as Record<string, unknown>
  savedWindow ??= { value: g.window }
  g.window = fake
}

/** Puts back the `window` global replaced by `withWindow`, when one was replaced. */
function restoreGlobalWindow(): void {
  if (savedWindow === undefined) return
  ;(globalThis as Record<string, unknown>).window = savedWindow.value
  savedWindow = undefined
}

/** Dispatches a cancelable keydown on the document of `dom`; false when it was prevented. */
function pressKey(dom: IMountedDom, init: KeyboardEventInit): boolean {
  return dom.window.document.dispatchEvent(
    new dom.window.KeyboardEvent('keydown', { cancelable: true, ...init })
  )
}

/** Collects runtime errors reported while `run` executes. */
function collectReports(run: () => void): IReported[] {
  /** Errors reported by the layout helpers. */
  const reports: IReported[] = []
  /** Removes the listener. */
  const stop = onRuntimeError((error) => reports.push(error as IReported))
  try {
    run()
  } finally {
    stop()
  }
  return reports
}

describe('layout storage', () => {
  it('builds coded layout errors that keep their cause', () => {
    /** Error without a cause. */
    const plain = createLayoutError(LayoutErrorCode.CONTEXT_MISSING, 'no shell')
    expect(plain).toBeInstanceOf(Error)
    expect(plain.source).toBe(LAYOUT_ERROR_SOURCE)
    expect(plain.code).toBe('CONTEXT_MISSING')
    expect('cause' in plain).toBe(false)
    /** Underlying failure. */
    const cause = new Error('quota')
    /** Error wrapping it. */
    const wrapped = createLayoutError(LayoutErrorCode.STORAGE_WRITE_FAILED, 'write', cause)
    expect(wrapped.cause).toBe(cause)
  })

  it('normalizes keys and clamps widths, including blank ids, non-finite and inverted bounds', () => {
    expect(storageKeyForLayout('  ')).toBe('partom:layout:default')
    expect(storageKeyForLayout(' ide ')).toBe('partom:layout:ide')
    expect(clampPixelWidth(Number.NaN, 100.4, 300)).toBe(100)
    expect(clampPixelWidth(50, 300, 100)).toBe(100)
    expect(clampPixelWidth(500, 300, 100)).toBe(300)
    expect(clampPixelWidth(150.6, 100, 300)).toBe(151)
  })

  it('reads nothing without a window and writes nothing without one', () => {
    expect(readPersistedLayout('partom:layout:x')).toEqual({})
    expect(() => writePersistedLayout('partom:layout:x', { drawerOpen: true })).not.toThrow()
  })

  it('keeps only valid sizes, collapsed flags, drawer flag and a permutation of cells', () => {
    /** Window whose storage holds the payloads. */
    const dom = useDom()
    /** Key used by this test. */
    const key = 'partom:layout:read'
    dom.window.localStorage.setItem(
      key,
      JSON.stringify({
        sizes: { a: 10.6, b: -1, c: 'x', d: null },
        collapsed: { a: true, b: 'yes', c: false },
        drawerOpen: true,
        cells: { a: 'b', b: 'a' }
      })
    )
    expect(readPersistedLayout(key)).toEqual({
      sizes: { a: 11 },
      collapsed: { a: true, c: false },
      drawerOpen: true,
      cells: { a: 'b', b: 'a' }
    })

    dom.window.localStorage.setItem(
      key,
      JSON.stringify({ sizes: [1], collapsed: [true], drawerOpen: 'no' })
    )
    expect(readPersistedLayout(key)).toEqual({ sizes: {}, collapsed: {}, drawerOpen: undefined })

    for (const cells of [{ a: 1 }, { a: 'c', b: 'c' }, { a: 'b' }, ['a'], null]) {
      dom.window.localStorage.setItem(key, JSON.stringify({ cells }))
      expect(readPersistedLayout(key).cells, JSON.stringify(cells)).toBeUndefined()
    }

    for (const raw of ['[1,2]', 'null', '7', '']) {
      dom.window.localStorage.setItem(key, raw)
      expect(readPersistedLayout(key), raw).toEqual({})
    }
  })

  it('reports unreadable JSON as STORAGE_READ_FAILED and returns empty state', () => {
    /** Window whose storage holds broken JSON. */
    const dom = useDom()
    dom.window.localStorage.setItem('partom:layout:broken', '{oops')
    /** Reported errors. */
    const reports = collectReports(() => {
      expect(readPersistedLayout('partom:layout:broken')).toEqual({})
    })
    expect(reports).toHaveLength(1)
    expect(reports[0]?.source).toBe(LAYOUT_ERROR_SOURCE)
    expect(reports[0]?.code).toBe(LayoutErrorCode.STORAGE_READ_FAILED)
    expect(reports[0]?.message).toContain('partom:layout:broken')
    expect(reports[0]?.cause).toBeInstanceOf(SyntaxError)
  })

  it('reports an inaccessible localStorage and a failing write without throwing', () => {
    /** Access failure raised by the storage getter. */
    const denied = new Error('denied')
    withWindow({
      get localStorage(): Storage {
        throw denied
      }
    })
    /** Reported errors of the read. */
    const readReports = collectReports(() => {
      expect(readPersistedLayout('partom:layout:x')).toEqual({})
    })
    expect(readReports.map((error) => error.code)).toEqual([LayoutErrorCode.STORAGE_READ_FAILED])
    expect(readReports[0]?.cause).toBe(denied)

    /** Quota failure raised by `setItem`. */
    const quota = new Error('quota')
    withWindow({
      localStorage: {
        setItem: () => {
          throw quota
        }
      }
    })
    /** Reported errors of the write. */
    const writeReports = collectReports(() => {
      writePersistedLayout('partom:layout:x', { drawerOpen: true })
    })
    expect(writeReports.map((error) => error.code)).toEqual([LayoutErrorCode.STORAGE_WRITE_FAILED])
    expect(writeReports[0]?.cause).toBe(quota)
  })
})

describe('LayoutController', () => {
  it('applies default sizes and collapsed regions, then persisted overrides', () => {
    /** Window whose storage holds a saved layout. */
    const dom = useDom()
    dom.window.localStorage.setItem(
      'partom:layout:saved',
      JSON.stringify({
        sizes: { sidebar: 9999, aside: 300.4 },
        collapsed: { footer: true, header: false },
        drawerOpen: true
      })
    )
    /** Controller hydrated from the saved layout. */
    const controller = createLayoutController({
      layoutId: ' saved ',
      defaultSizes: { sidebar: 10, main: 500.2, bad: -3, nan: Number.NaN },
      defaultCollapsed: ['header'],
      maxSidebarWidth: 400
    })
    /** Hydrated snapshot. */
    const snapshot = controller.getSnapshot()
    expect(snapshot.layoutId).toBe('saved')
    expect(snapshot.sidebarWidth).toBe(400)
    expect(snapshot.sizes).toMatchObject({ sidebar: 400, aside: 300, main: 500 })
    expect(snapshot.sizes).not.toHaveProperty('bad')
    expect(snapshot.sizes).not.toHaveProperty('nan')
    expect(controller.isCollapsed('header')).toBe(false)
    expect(controller.isCollapsed('footer')).toBe(true)
    expect(snapshot.drawerOpen).toBe(true)
  })

  it('reads sizes with fallbacks, clamps set sizes and persists only real changes', () => {
    /** Window whose storage receives the writes. */
    const dom = useDom()
    /** Controller under test. */
    const controller = createLayoutController({ layoutId: 'sizes', defaultSidebarWidth: 200 })
    /** Number of snapshot notifications. */
    let notified = 0
    /** Removes the subscription. */
    const unsubscribe = controller.subscribe(() => {
      notified += 1
    })
    expect(controller.getSize('custom')).toBe(220)
    expect(controller.getSize('custom', 33.7)).toBe(34)
    expect(controller.adjustSidebarWidth(30)).toBe(230)
    expect(controller.adjustSidebarWidth(-500)).toBe(140)
    expect(controller.setSize('aside', Number.POSITIVE_INFINITY)).toBe(0)
    expect(controller.setSize('aside', -20)).toBe(0)
    expect(notified).toBe(3)
    expect(
      JSON.parse(dom.window.localStorage.getItem('partom:layout:sizes') ?? '{}')
    ).toMatchObject({ sizes: { sidebar: 140, aside: 0 } })
    unsubscribe()
    controller.setSize('aside', 5)
    expect(notified).toBe(3)
  })

  it('collapses regions and opens the drawer only on change', () => {
    /** Controller under test. */
    const controller = createLayoutController()
    /** Snapshot notifications. */
    let notified = 0
    controller.subscribe(() => {
      notified += 1
    })
    controller.setCollapsed('aside', false)
    controller.setDrawerOpen(false)
    expect(notified).toBe(0)
    expect(controller.toggleCollapsed('aside')).toBe(true)
    expect(controller.isCollapsed('aside')).toBe(true)
    controller.setCollapsed('aside', true)
    expect(controller.toggleCollapsed('aside')).toBe(false)
    expect(controller.toggleCollapsed()).toBe(true)
    expect(controller.getSnapshot().collapsed.sidebar).toBe(true)
    expect(controller.toggleDrawer()).toBe(true)
    expect(controller.getSnapshot().drawerOpen).toBe(true)
    expect(notified).toBe(4)
  })

  it('updates bounds and drawer mode, re-clamping the sidebar and staying quiet without a change', () => {
    /** Controller under test. */
    const controller = createLayoutController({ defaultSidebarWidth: 300 })
    /** Snapshot notifications. */
    let notified = 0
    controller.subscribe(() => {
      notified += 1
    })
    controller.updateConfig({})
    expect(notified).toBe(0)
    controller.updateConfig({ maxSidebarWidth: 250, drawerMode: true })
    expect(notified).toBe(1)
    expect(controller.getSnapshot()).toMatchObject({
      sidebarWidth: 250,
      maxSidebarWidth: 250,
      drawerMode: true
    })
    controller.updateConfig({ minSidebarWidth: 100, defaultSidebarWidth: 120 })
    expect(controller.getSnapshot().minSidebarWidth).toBe(100)
    expect(notified).toBe(2)
  })

  it('registers region elements, ignores stale disposers and clears focus on unregister', () => {
    /** Window owning the region elements. */
    const dom = useDom()
    /** Controller under test. */
    const controller = createLayoutController()
    /** Main region element. */
    const main = dom.window.document.createElement('div')
    /** Replacement main region element. */
    const mainAgain = dom.window.document.createElement('div')
    /** Custom region element. */
    const custom = dom.window.document.createElement('div')
    /** Disposer of the first main registration. */
    const disposeMain = controller.registerRegionElement('main', main)
    controller.registerRegionElement('tools', custom)
    expect(controller.getSnapshot().registeredRegions).toEqual(['main', 'tools'])
    controller.markFocusedRegion('main')
    controller.markFocusedRegion('main')
    expect(main.getAttribute('data-region-focused')).toBe('true')
    expect(custom.getAttribute('data-region-focused')).toBe('false')
    controller.registerRegionElement('main', mainAgain)
    expect(mainAgain.getAttribute('data-region-focused')).toBe('true')
    disposeMain()
    expect(controller.getSnapshot().registeredRegions).toEqual(['main', 'tools'])
    controller.registerRegionElement('main', null)()
    expect(controller.getSnapshot().registeredRegions).toEqual(['tools'])
    expect(controller.getSnapshot().focusedRegion).toBeNull()
    controller.registerRegionElement('absent', null)
    expect(controller.getSnapshot().registeredRegions).toEqual(['tools'])
  })

  it('cycles focus forwards and backwards over visible regions, starting from the focused element', () => {
    /** Window owning the region elements. */
    const dom = useDom()
    /** Document of the window. */
    const doc = dom.window.document
    /** Controller in drawer mode with a closed drawer. */
    const controller = createLayoutController({ drawerMode: true })
    expect(controller.focusNextRegion()).toBeNull()
    /** Region elements by id, attached to the document. */
    const els: Record<string, HTMLElement> = {}
    for (const id of ['header', 'sidebar', 'main', 'aside', 'footer']) {
      /** Focusable region element. */
      const el = doc.createElement('div')
      el.tabIndex = -1
      doc.body.append(el)
      els[id] = el
      controller.registerRegionElement(id, el)
    }
    /** Detached region element, never focusable. */
    const detached = doc.createElement('div')
    controller.registerRegionElement('detached', detached)
    controller.setCollapsed('aside', true)
    /** Button inside main; focusing it makes main the active region. */
    const inner = doc.createElement('button')
    els.main?.append(inner)
    inner.focus()
    expect(controller.focusNextRegion()).toBe('footer')
    expect(doc.activeElement).toBe(els.footer)
    expect(controller.cycleRegionFocus()).toBe('header')
    expect(controller.focusNextRegion(true)).toBe('footer')
    controller.markFocusedRegion(null)
    els.footer?.blur()
    expect(controller.focusNextRegion(true)).toBe('footer')
    controller.markFocusedRegion(null)
    els.footer?.blur()
    expect(controller.focusNextRegion()).toBe('header')
    controller.setDrawerOpen(true)
    controller.markFocusedRegion('header')
    expect(controller.focusNextRegion()).toBe('sidebar')
  })

  it('skips a collapsed sidebar outside drawer mode', () => {
    /** Window owning the region elements. */
    const dom = useDom()
    /** Controller with a collapsed sidebar. */
    const controller = createLayoutController({ defaultCollapsed: ['sidebar'] })
    for (const id of ['sidebar', 'main']) {
      /** Region element attached to the document. */
      const el = dom.window.document.createElement('div')
      dom.window.document.body.append(el)
      controller.registerRegionElement(id, el)
    }
    expect(controller.focusNextRegion()).toBe('main')
    expect(controller.focusNextRegion()).toBe('main')
  })

  it('cycles on F6 and Shift+F6 from the attached keyboard target and ignores modified keys', () => {
    /** Window owning the keyboard target. */
    const dom = useDom()
    /** Controller under test. */
    const controller = createLayoutController()
    for (const id of ['header', 'main']) {
      /** Region element attached to the document. */
      const el = dom.window.document.createElement('div')
      dom.window.document.body.append(el)
      controller.registerRegionElement(id, el)
    }
    /** Removes the keyboard listener. */
    const detach = controller.attachKeyboard(dom.window.document)
    expect(pressKey(dom, { key: 'F5' })).toBe(true)
    expect(pressKey(dom, { key: 'F6', ctrlKey: true })).toBe(true)
    expect(pressKey(dom, { key: 'F6', altKey: true })).toBe(true)
    expect(pressKey(dom, { key: 'F6', metaKey: true })).toBe(true)
    expect(controller.getSnapshot().focusedRegion).toBeNull()
    expect(pressKey(dom, { key: 'F6' })).toBe(false)
    expect(controller.getSnapshot().focusedRegion).toBe('header')
    pressKey(dom, { key: 'F6', shiftKey: true })
    expect(controller.getSnapshot().focusedRegion).toBe('main')
    detach()
    pressKey(dom, { key: 'F6' })
    expect(controller.getSnapshot().focusedRegion).toBe('main')
  })

  it('attaches the keyboard to window by default and does nothing without a window', () => {
    /** Controller attached without any window. */
    const headless = createLayoutController()
    expect(() => headless.attachKeyboard()()).not.toThrow()
    /** Window receiving the default listener. */
    const dom = useDom()
    /** Controller attached to the global window. */
    const controller = createLayoutController()
    /** Region element attached to the document. */
    const el = dom.window.document.createElement('div')
    dom.window.document.body.append(el)
    controller.registerRegionElement('main', el)
    /** Removes the listener. */
    const detach = controller.attachKeyboard()
    dom.window.dispatchEvent(new dom.window.KeyboardEvent('keydown', { key: 'F6' }))
    expect(controller.getSnapshot().focusedRegion).toBe('main')
    detach()
  })
})
