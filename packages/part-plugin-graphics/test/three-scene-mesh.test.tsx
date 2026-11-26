/**
 * Acceptance tests for `graphics:three-scene` mesh format validation and boundary recovery:
 * selecting an unsupported legacy `.obj` scan throws `GRAPHICS_UNSUPPORTED_MESH`, displays `"3D
 * preview unavailable"` via the nearest node boundary, reports once to the error outlet, and
 * recovers automatically when switching back to a supported mesh.
 */
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GraphicsErrorCode, GraphicsThreeScene } from '../src/index.ts'

/** Minimal contract of `ErrorOutletController` loaded from `@migaia/part-plugin-react/shell`. */
type IErrorOutletLike = {
  readonly get: () => {
    readonly entries: readonly {
      readonly code: string
      readonly count: number
      readonly cause: unknown
    }[]
  }
}

/** Minimal JSDOM environment harness. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly cleanup: () => void
}

/** Workspace require scoped to load JSDOM without touching package manifests. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Active DOM harnesses cleaned up after each test. */
const activeHarnesses: IDomHarness[] = []

afterEach(() => {
  vi.restoreAllMocks()
  while (activeHarnesses.length > 0) activeHarnesses.pop()?.cleanup()
})

/** Loads `ShellErrorBoundary` and `ErrorOutletController` from `@migaia/part-plugin-react/shell`. */
async function loadShellBoundary(): Promise<{
  readonly ShellErrorBoundary: ComponentType<Record<string, unknown>>
  readonly ErrorOutletController: new () => IErrorOutletLike
}> {
  /** Built shell runtime module URL. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/shell/index.js')
  ).href
  return (await import(url)) as {
    readonly ShellErrorBoundary: ComponentType<Record<string, unknown>>
    readonly ErrorOutletController: new () => IErrorOutletLike
  }
}

/** Creates an isolated JSDOM harness for React 19 error boundary rendering. */
function createDomHarness(): IDomHarness {
  /** JSDOM constructor. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => {
      readonly window: Window & typeof globalThis
    }
  }
  /** Isolated browser window. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  /** Previous globals restored on cleanup. */
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLCanvasElement: globalThis.HTMLCanvasElement,
    actEnv: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLCanvasElement: dom.window.HTMLCanvasElement,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Root mount container. */
  const container = dom.window.document.getElementById('root') as HTMLDivElement
  /** React 19 root. */
  const root = createRoot(container)
  return {
    container,
    root,
    cleanup(): void {
      act(() => {
        root.unmount()
      })
      dom.window.close()
      Object.assign(globalThis, {
        window: prev.window,
        document: prev.document,
        HTMLElement: prev.HTMLElement,
        HTMLCanvasElement: prev.HTMLCanvasElement,
        IS_REACT_ACT_ENVIRONMENT: prev.actEnv
      })
    }
  }
}

describe('graphics:three-scene mesh validation and boundary recovery', () => {
  it('wires product-detail 3D preview boundary with fallback title and resetOn previewAsset', () => {
    /** Product detail page metadata in `examples/product-admin`. */
    const detailPath = resolve(
      import.meta.dirname,
      '../../../examples/product-admin/pages/product-detail.json'
    )
    const detailText = readFileSync(detailPath, 'utf8')
    expect(detailText).toContain('"value": "obj-scan"')
    expect(detailText).toContain('"label": "Legacy scan (.obj)"')
    expect(detailText).toContain('"fallbackTitle": "3D preview unavailable"')
    expect(detailText).toContain('"part": "graphics:three-scene"')
    expect(detailText).toContain('"select": "previewAsset"')
  })

  it('shows 3D preview unavailable, reports once to error outlet on .obj mesh, and recovers on valid mesh', async () => {
    const { ShellErrorBoundary, ErrorOutletController } = await loadShellBoundary()
    /** Isolated error outlet counting boundary reports. */
    const outlet = new ErrorOutletController()
    /** Isolated DOM harness. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)

    // Suppress expected React error-boundary console noise during the deliberate render throw.
    vi.spyOn(console, 'error').mockImplementation(() => {})

    // 1. Initial supported edition renders `graphics:three-scene` with zero errors.
    act(() => {
      harness.root.render(
        createElement(
          ShellErrorBoundary,
          {
            boundaryId: 'detail-3d-boundary-box',
            fallbackTitle: '3D preview unavailable',
            fallbackText: 'This asset format cannot be rendered.',
            resetKeys: ['icosahedron'],
            controller: outlet
          },
          createElement(GraphicsThreeScene, {
            mesh: 'icosahedron',
            animate: false,
            testId: 'product-3d-canvas'
          })
        )
      )
    })
    expect(
      harness.container
        .querySelector('[data-testid="product-3d-canvas"]')
        ?.getAttribute('data-graphics-part')
    ).toBe('three-scene')
    expect(outlet.get().entries).toHaveLength(0)

    // 2. Selecting legacy `.obj` scan throws `GRAPHICS_UNSUPPORTED_MESH`, displays fallback, reports once.
    act(() => {
      harness.root.render(
        createElement(
          ShellErrorBoundary,
          {
            boundaryId: 'detail-3d-boundary-box',
            fallbackTitle: '3D preview unavailable',
            fallbackText: 'This asset format cannot be rendered.',
            resetKeys: ['obj-scan'],
            controller: outlet
          },
          createElement(GraphicsThreeScene, {
            mesh: 'obj-scan',
            animate: false,
            testId: 'product-3d-canvas'
          })
        )
      )
    })
    expect(harness.container.textContent).toContain('3D preview unavailable')
    expect(harness.container.querySelector('[data-testid="product-3d-canvas"]')).toBeNull()
    /** Error outlet entries after the unsupported mesh throw. */
    const entries = outlet.get().entries
    expect(entries).toHaveLength(1)
    expect(entries[0].count).toBe(1)
    /** Preserved original graphics error carried on `boundaryError.cause`. */
    const boundaryErr = entries[0].cause as {
      readonly cause?: { readonly source?: string; readonly code?: string }
    }
    expect(boundaryErr.cause?.source).toBe('part.graphics')
    expect(boundaryErr.cause?.code).toBe(GraphicsErrorCode.UNSUPPORTED_MESH)

    // 3. Switching back to a supported edition (`torus`) resets the boundary and restores rendering.
    act(() => {
      harness.root.render(
        createElement(
          ShellErrorBoundary,
          {
            boundaryId: 'detail-3d-boundary-box',
            fallbackTitle: '3D preview unavailable',
            fallbackText: 'This asset format cannot be rendered.',
            resetKeys: ['torus'],
            controller: outlet
          },
          createElement(GraphicsThreeScene, {
            mesh: 'torus',
            animate: false,
            testId: 'product-3d-canvas'
          })
        )
      )
    })
    expect(harness.container.textContent).not.toContain('3D preview unavailable')
    expect(
      harness.container
        .querySelector('[data-testid="product-3d-canvas"]')
        ?.getAttribute('data-graphics-part')
    ).toBe('three-scene')
    expect(outlet.get().entries).toHaveLength(1)
  })
})
