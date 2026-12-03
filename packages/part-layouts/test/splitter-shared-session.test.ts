/**
 * Shared splitter pointer-drag session and edge-aware scale region resizing:
 *
 * Contract of `SplitterDragSession` (`src/drag.ts`):
 *
 * - `new SplitterDragSession({ axis?, edge?, startCoord, startSize, min?, max?, pointerId?,
 *   captureTarget?, onSize })`:
 *
 *   - `axis`: `'x'` (default, reads `clientX`) or `'y'` (reads `clientY`).
 *   - `edge`: `'end'` (default; dragging right/down increases size) or `'start'` (separator sits on the
 *     leading left/top edge of a right- or bottom-docked region, so dragging left/up increases
 *     size).
 *   - `min` / `max`: optional pixel bounds applied before invoking `onSize(nextSize)`.
 *   - Removes global `pointermove`, `pointerup`, and `pointercancel` listeners when the pointer is
 *     released, cancelled, or `dispose()` is called.
 * - Both `LayoutSplitter` (`layout:splitter`) and `LayoutScaleRegion` (`layout:scale-region`) share
 *   `SplitterDragSession` for pointer dragging (no duplicate `window` pointer-move listener), and
 *   `LayoutScaleRegion` respects `edge: 'end' | 'start'` for both pointer drag and arrow keys.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { join, resolve } from 'node:path'
import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SplitterDragSession } from '../src/drag.ts'
import * as layouts from '../src/index.ts'
import { LayoutRegion } from '../src/parts/region/index.tsx'
import { LayoutShellGrid } from '../src/parts/shell-grid/index.tsx'
import { LayoutSplitter } from '../src/parts/splitter/index.tsx'

/** Workspace require scoped to load JSDOM the same way existing layout tests do. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Source root directory of `@migaia/part-layouts` inspected for single drag-listener ownership. */
const SRC_DIR = resolve(import.meta.dirname, '../src')

/** Saved global properties restored when unmounting a JSDOM test window. */
type ISavedGlobals = {
  readonly window: unknown
  readonly document: unknown
  readonly HTMLElement: unknown
  readonly localStorage: unknown
  readonly actEnv: unknown
}

/** Mounted JSDOM window paired with the globals it replaced. */
type IMountedDom = {
  readonly dom: { readonly window: Window & typeof globalThis }
  readonly saved: ISavedGlobals
}

/** Generalized options accepted by `SplitterDragSession` across both axes and separator edges. */
type ISplitterDragSessionOptions = {
  readonly axis?: 'x' | 'y'
  readonly edge?: 'start' | 'end'
  readonly startCoord: number
  readonly startSize: number
  readonly min?: number
  readonly max?: number
  readonly pointerId?: number
  readonly captureTarget?: HTMLElement
  readonly onSize: (nextSize: number) => void
}

/** Disposable session handle returned by `new SplitterDragSession(...)`. */
type ISplitterSessionHandle = {
  dispose(): void
}

/** Installs an isolated JSDOM instance on `globalThis` for pointer and keyboard tests. */
function mountDom(): IMountedDom {
  /** JSDOM constructor loaded from workspace dependencies. */
  const jsdomModule = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => { readonly window: Window & typeof globalThis }
  }
  /** Fresh JSDOM document containing a `#root` mount container. */
  const dom = new jsdomModule.JSDOM(
    '<!doctype html><html><body><div id="root"></div></body></html>',
    {
      url: 'http://localhost/'
    }
  )
  /** Mutable view of `globalThis` used to install and restore DOM globals. */
  const globals = globalThis as Record<string, unknown>
  /** Snapshot of prior global bindings before installing JSDOM. */
  const saved: ISavedGlobals = {
    window: globals.window,
    document: globals.document,
    HTMLElement: globals.HTMLElement,
    localStorage: globals.localStorage,
    actEnv: globals.IS_REACT_ACT_ENVIRONMENT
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

/** Closes `dom` and restores the global bindings captured by `mountDom`. */
function unmountDom(mounted: IMountedDom): void {
  mounted.dom.window.close()
  Object.assign(globalThis, {
    window: mounted.saved.window,
    document: mounted.saved.document,
    HTMLElement: mounted.saved.HTMLElement,
    localStorage: mounted.saved.localStorage,
    IS_REACT_ACT_ENVIRONMENT: mounted.saved.actEnv
  })
}

/** Instantiates `SplitterDragSession` with the generalized axis/edge options contract. */
function openDragSession(options: ISplitterDragSessionOptions): ISplitterSessionHandle {
  /** Generalized constructor signature of `SplitterDragSession`. */
  const SessionCtor = SplitterDragSession as unknown as new (
    opts: ISplitterDragSessionOptions
  ) => ISplitterSessionHandle
  return new SessionCtor(options)
}

/** Resolves a component exported from the `@migaia/part-layouts` barrel. */
function requireBarrelComponent(name: string): ComponentType<Record<string, unknown>> {
  /** Exported value looked up by component name on the package barrel. */
  const candidate = (layouts as Record<string, unknown>)[name]
  expect(typeof candidate, `${name} exported from @migaia/part-layouts`).toBe('function')
  return candidate as ComponentType<Record<string, unknown>>
}

/** Dispatches a synthetic pointer event on `target` with `clientX`, `clientY`, and primary button. */
function dispatchPointer(
  win: Window & typeof globalThis,
  target: EventTarget,
  type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointercancel',
  clientX: number,
  clientY: number
): void {
  target.dispatchEvent(
    new win.MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      button: 0,
      clientX,
      clientY
    })
  )
}

/**
 * Dispatches a pointer drag sequence (`pointerdown` on `separator`, move and release on `win`)
 * inside `act`.
 */
function dragSeparatorInAct(
  win: Window & typeof globalThis,
  separator: HTMLElement,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): void {
  act(() => {
    dispatchPointer(win, separator, 'pointerdown', fromX, fromY)
  })
  act(() => {
    dispatchPointer(win, win, 'pointermove', toX, toY)
  })
  act(() => {
    dispatchPointer(win, win, 'pointerup', toX, toY)
  })
}

/** Dispatches a bubbling `keydown` event for `key` on `separator` inside `act`. */
function pressKeyInAct(win: Window & typeof globalThis, separator: HTMLElement, key: string): void {
  act(() => {
    separator.dispatchEvent(
      new win.KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
    )
  })
}

/** Renders `LayoutScaleRegion` with `props` and returns its rendered `role="separator"` element. */
function renderScaleSeparator(
  container: HTMLElement,
  root: Root,
  props: Readonly<Record<string, unknown>>
): HTMLElement {
  /** Scale region React component resolved from the package barrel. */
  const ScaleRegion = requireBarrelComponent('LayoutScaleRegion')
  act(() => {
    root.render(createElement(ScaleRegion, props, 'region-body'))
  })
  /** Rendered ARIA separator element inside the scale region. */
  const separator = container.querySelector('[role="separator"]') as HTMLElement | null
  expect(separator, 'scale region renders a separator').not.toBeNull()
  return separator as HTMLElement
}

/** Unmounts `root` inside React `act` so teardown does not nest callbacks in `finally` blocks. */
function unmountRootInAct(root: Root): void {
  act(() => {
    root.unmount()
  })
}

/** Appends `nextSize` into `recorded` without declaring inline closures inside test bodies. */
function createSizeRecorder(recorded: number[]): (nextSize: number) => void {
  return (nextSize: number) => {
    recorded.push(nextSize)
  }
}

/**
 * Collects every `.ts`/`.tsx` source path under `dir` whose text registers a `pointermove`
 * listener.
 */
function findPointerMoveListenerFiles(dir: string): string[] {
  /** Matching relative file paths that subscribe to `pointermove`. */
  const matches: string[] = []
  /** Explicit directory stack for iterative single-pass traversal. */
  const stack: string[] = [dir]
  while (stack.length > 0) {
    /** Current directory popped from the traversal stack. */
    const current = stack.pop() as string
    for (const entry of readdirSync(current, { withFileTypes: true })) {
      /** Full filesystem path of the current directory entry. */
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        stack.push(full)
      } else if (/\.(?:ts|tsx)$/.test(entry.name)) {
        /** UTF-8 source text of the candidate module. */
        const source = readFileSync(full, 'utf8')
        if (/addEventListener\(\s*['"]pointermove['"]/.test(source)) {
          matches.push(full.slice(dir.length + 1).replace(/\\/g, '/'))
        }
      }
    }
  }
  return matches
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('shared splitter drag session and edge-aware scale resizing', () => {
  it('supports x and y axes and start/end edge directions in SplitterDragSession with clamping', () => {
    /** Isolated DOM environment providing `window` pointer events. */
    const mounted = mountDom()
    try {
      /** Sizes emitted during an x-axis trailing-edge (`edge: 'end'`) drag. */
      const xEndSizes: number[] = []
      /** Active horizontal trailing-edge drag session. */
      const xEnd = openDragSession({
        axis: 'x',
        edge: 'end',
        startCoord: 100,
        startSize: 240,
        min: 160,
        max: 400,
        onSize: createSizeRecorder(xEndSizes)
      })
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 155, 900)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', -300, 900)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointerup', -300, 900)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 220, 900)
      xEnd.dispose()
      expect(xEndSizes).toEqual([295, 160])

      /**
       * Sizes emitted during an x-axis leading-edge (`edge: 'start'`) drag for a right-docked
       * region.
       */
      const xStartSizes: number[] = []
      /** Active horizontal leading-edge drag session where moving left grows the region. */
      const xStart = openDragSession({
        axis: 'x',
        edge: 'start',
        startCoord: 500,
        startSize: 300,
        min: 200,
        max: 600,
        onSize: createSizeRecorder(xStartSizes)
      })
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 420, 50)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 800, 50)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointercancel', 800, 50)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 350, 50)
      xStart.dispose()
      expect(xStartSizes).toEqual([380, 200])

      /** Sizes emitted during a y-axis trailing-edge (`edge: 'end'`) drag. */
      const yEndSizes: number[] = []
      /** Active vertical trailing-edge drag session reading `clientY`. */
      const yEnd = openDragSession({
        axis: 'y',
        edge: 'end',
        startCoord: 200,
        startSize: 180,
        min: 120,
        max: 360,
        onSize: createSizeRecorder(yEndSizes)
      })
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 999, 260)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointerup', 999, 260)
      yEnd.dispose()
      expect(yEndSizes).toEqual([240])

      /** Sizes emitted during a y-axis leading-edge (`edge: 'start'`) drag. */
      const yStartSizes: number[] = []
      /** Active vertical leading-edge drag session where moving up grows the region. */
      const yStart = openDragSession({
        axis: 'y',
        edge: 'start',
        startCoord: 300,
        startSize: 200,
        min: 120,
        max: 360,
        onSize: createSizeRecorder(yStartSizes)
      })
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointermove', 0, 250)
      dispatchPointer(mounted.dom.window, mounted.dom.window, 'pointerup', 0, 250)
      yStart.dispose()
      expect(yStartSizes).toEqual([250])
    } finally {
      unmountDom(mounted)
    }
  })

  it('grows a right-docked scale region on ArrowLeft and leftward drag when edge is start, and rightward when edge is end', () => {
    /** Isolated DOM environment for mounting `LayoutScaleRegion`. */
    const mounted = mountDom()
    /** Root mount container element. */
    const container = mounted.dom.window.document.getElementById('root') as HTMLElement
    /** React root rendering the scale regions under test. */
    const root = createRoot(container)
    try {
      /** Separator of a right-docked region whose leading (`start`) border faces the neighbour. */
      const rightDocked = renderScaleSeparator(container, root, {
        axis: 'x',
        edge: 'start',
        minWidth: 200,
        maxWidth: 600,
        step: 15,
        defaultSize: 300,
        storageKey: 'layout:ops-board/ops-side-start',
        'aria-label': '右侧栏'
      })
      pressKeyInAct(mounted.dom.window, rightDocked, 'ArrowLeft')
      expect(rightDocked.getAttribute('aria-valuenow')).toBe('315')
      pressKeyInAct(mounted.dom.window, rightDocked, 'ArrowRight')
      expect(rightDocked.getAttribute('aria-valuenow')).toBe('300')
      dragSeparatorInAct(mounted.dom.window, rightDocked, 500, 100, 410, 100)
      expect(rightDocked.getAttribute('aria-valuenow')).toBe('390')

      /** Separator of a left-docked/standalone region whose trailing (`end`) border grows rightward. */
      const leftDocked = renderScaleSeparator(container, root, {
        axis: 'x',
        edge: 'end',
        minWidth: 200,
        maxWidth: 600,
        step: 15,
        defaultSize: 300,
        storageKey: 'layout:ops-board/ops-side-end',
        'aria-label': '左侧栏'
      })
      pressKeyInAct(mounted.dom.window, leftDocked, 'ArrowRight')
      expect(leftDocked.getAttribute('aria-valuenow')).toBe('315')
      dragSeparatorInAct(mounted.dom.window, leftDocked, 200, 100, 260, 100)
      expect(leftDocked.getAttribute('aria-valuenow')).toBe('375')
    } finally {
      unmountRootInAct(root)
      unmountDom(mounted)
    }
  })

  it('routes both LayoutSplitter and LayoutScaleRegion pointer drags through SplitterDragSession without duplicate drag listeners', () => {
    /** Spy observing `SplitterDragSession.prototype.handleEvent` across both splitter components. */
    const handleEventSpy = vi.spyOn(SplitterDragSession.prototype, 'handleEvent')
    /** Isolated DOM environment for mounting both `LayoutShellGrid` and `LayoutScaleRegion`. */
    const mounted = mountDom()
    /** Root mount container element. */
    const container = mounted.dom.window.document.getElementById('root') as HTMLElement
    /** React root shared sequentially between the shell splitter and the scale region. */
    const root = createRoot(container)
    try {
      act(() => {
        root.render(
          createElement(
            LayoutShellGrid,
            { layoutId: 'shared-session-shell', defaultSidebarWidth: 240 },
            createElement(LayoutRegion, { regionId: 'sidebar', title: 'Nav' }),
            createElement(LayoutSplitter, { regionId: 'sidebar' }),
            createElement(LayoutRegion, { regionId: 'main', title: 'Main' })
          )
        )
      })
      /** Rendered sidebar splitter element inside `LayoutShellGrid`. */
      const sidebarSplitter = container.querySelector(
        '[data-testid="layout-splitter"]'
      ) as HTMLElement
      dragSeparatorInAct(mounted.dom.window, sidebarSplitter, 240, 80, 290, 80)
      /** Rendered shell grid root reflecting updated sidebar width. */
      const shell = container.querySelector('[data-testid="layout-shell-grid"]') as HTMLElement
      expect(shell.getAttribute('data-sidebar-width')).toBe('290')
      /** Recorded `SplitterDragSession.handleEvent` invocation count after dragging the sidebar. */
      const callsAfterSidebar = handleEventSpy.mock.calls.length
      expect(callsAfterSidebar).toBeGreaterThan(0)

      /**
       * Rendered scale region separator verifying it also delegates pointer drag to
       * `SplitterDragSession`.
       */
      const scaleSeparator = renderScaleSeparator(container, root, {
        axis: 'x',
        minWidth: 180,
        maxWidth: 520,
        defaultSize: 260,
        storageKey: 'layout:ops-board/shared-scale',
        'aria-label': '侧栏'
      })
      dragSeparatorInAct(mounted.dom.window, scaleSeparator, 260, 80, 320, 80)
      expect(scaleSeparator.getAttribute('aria-valuenow')).toBe('320')
      expect(handleEventSpy.mock.calls.length).toBeGreaterThan(callsAfterSidebar)

      /** Source modules under `src/` that attach global `pointermove` drag listeners. */
      const listenerFiles = findPointerMoveListenerFiles(SRC_DIR)
      expect(listenerFiles).toEqual(['drag.ts'])
    } finally {
      unmountRootInAct(root)
      unmountDom(mounted)
    }
  })
})
