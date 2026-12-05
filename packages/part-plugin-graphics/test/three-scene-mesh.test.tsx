/**
 * Real Chromium acceptance tests for `graphics:three-scene` with `three@0.187.0`:
 *
 * - Selecting an unsupported legacy `.obj` scan throws `GRAPHICS_UNSUPPORTED_MESH`, displays `"3D
 *   preview unavailable"` via `ShellErrorBoundary`, and reports once to the error outlet.
 * - Switching to a supported mesh (`icosahedron` / `torus`) loads real `three`, renders a WebGL
 *   `<canvas>`, and exposes `data-three-ready="true"` and `data-three-mode="webgl"`.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { commands } from 'vitest/browser'
import {
  ErrorOutletController,
  ShellErrorBoundary
} from '../../part-plugin-react/dist/shell/index.js'
import { GraphicsErrorCode, GraphicsThreeScene } from '../src/index.ts'

/** Active Chromium mount container and React 19 root cleaned up after each test. */
type IBrowserMount = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Mounted roots cleaned up in `afterEach`. */
const activeMounts: IBrowserMount[] = []

/** Creates a mounted container attached to `document.body` for real Chromium WebGL rendering. */
function createBrowserMount(): IBrowserMount {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Wrapper element hosting the React root. */
  const container = document.createElement('div')
  container.style.width = '360px'
  container.style.height = '260px'
  document.body.appendChild(container)
  /** React 19 client root. */
  const root = createRoot(container)
  /** Mount record tracked for cleanup. */
  const mount: IBrowserMount = { container, root }
  activeMounts.push(mount)
  return mount
}

/** Renders `element` into `mount` synchronously inside `act`. */
function renderInto(mount: IBrowserMount, element: ReactElement): void {
  act(() => {
    mount.root.render(element)
  })
}

/** Unmounts and removes a browser mount cleanly. */
function cleanupMount(mount: IBrowserMount): void {
  act(() => {
    mount.root.unmount()
  })
  mount.container.remove()
}

/** Polls until `ThreeSceneController` finishes lazy `import('three')` and marks ready. */
async function waitForThreeReady(container: HTMLDivElement, testId: string): Promise<HTMLElement> {
  /** Deadline for asynchronous `import('three')` and WebGL initialization. */
  const deadline = Date.now() + 8000
  while (Date.now() < deadline) {
    /** Rendered scene wrapper node. */
    const el = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
    if (el?.dataset.threeReady === 'true') return el
    await new Promise<void>((resolve) => {
      setTimeout(resolve, 25)
    })
  }
  const finalEl = container.querySelector<HTMLElement>(`[data-testid="${testId}"]`)
  throw new Error(
    `Timed out waiting for data-three-ready="true" (got ${finalEl?.dataset.threeReady ?? 'missing'})`
  )
}

/** Builds a bounded `GraphicsThreeScene` element for a given mesh version and error outlet. */
function makeBoundedScene(mesh: string, outlet: ErrorOutletController): ReactElement {
  return createElement(
    ShellErrorBoundary,
    {
      boundaryId: 'detail-3d-boundary-box',
      fallbackTitle: '3D preview unavailable',
      fallbackText: 'This asset format cannot be rendered.',
      resetKeys: [mesh],
      controller: outlet
    },
    createElement(GraphicsThreeScene, {
      mesh,
      width: 320,
      height: 240,
      animate: false,
      testId: 'product-3d-canvas'
    })
  )
}

afterEach(() => {
  vi.restoreAllMocks()
  while (activeMounts.length > 0) {
    const mount = activeMounts.pop()
    if (mount !== undefined) cleanupMount(mount)
  }
})

describe('graphics:three-scene real Three.js WebGL rendering and boundary recovery in Chromium', () => {
  it('wires product-detail 3D preview boundary with fallback title and resetOn previewAsset', async () => {
    /** Product detail page metadata read via Vitest browser command. */
    const detailText = await (
      commands as unknown as { readonly readProductDetailMetadata: () => Promise<string> }
    ).readProductDetailMetadata()
    expect(detailText).toContain('"value": "obj-scan"')
    expect(detailText).toContain('"text": { "$t": "detail:n3dAssetObjScan" }')
    expect(detailText).toContain('"fallbackTitle": { "$t": "detail:n3dFallbackTitle" }')
    expect(detailText).toContain('"part": "graphics:three-scene"')
    expect(detailText).toContain('"select": "previewAsset"')
  })

  it('shows 3D preview unavailable on .obj and really renders a WebGL Three.js scene on valid meshes', async () => {
    /** Isolated error outlet counting boundary reports. */
    const outlet = new ErrorOutletController()
    /** Real Chromium mount container. */
    const mount = createBrowserMount()

    // Suppress expected React error-boundary console noise during the deliberate render throw.
    vi.spyOn(console, 'error').mockImplementation(() => {})

    // 1. Initial supported mesh (`icosahedron`) loads real `three` and renders a WebGL canvas.
    renderInto(mount, makeBoundedScene('icosahedron', outlet))
    /** Mounted 3D scene element after lazy `import('three')` completes. */
    const initialHost = await waitForThreeReady(mount.container, 'product-3d-canvas')
    expect(initialHost.dataset.graphicsPart).toBe('three-scene')
    expect(initialHost.dataset.threeReady).toBe('true')
    expect(initialHost.dataset.threeMode).toBe('webgl')
    /** WebGL canvas rendered by Three.js WebGLRenderer. */
    const initialCanvas = initialHost.querySelector('canvas')
    expect(initialCanvas).not.toBeNull()
    expect(initialCanvas!.width).toBeGreaterThan(0)
    expect(initialCanvas!.height).toBeGreaterThan(0)
    expect(outlet.get().entries).toHaveLength(0)

    // 2. Selecting legacy `.obj` scan throws `GRAPHICS_UNSUPPORTED_MESH`, displays fallback, reports once.
    renderInto(mount, makeBoundedScene('obj-scan', outlet))
    expect(mount.container.textContent).toContain('3D preview unavailable')
    expect(mount.container.querySelector('[data-testid="product-3d-canvas"]')).toBeNull()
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

    // 3. Switching to another supported mesh (`torus`) recovers boundary and renders WebGL scene.
    renderInto(mount, makeBoundedScene('torus', outlet))
    /** Recovered 3D scene element after switching to `torus`. */
    const recoveredHost = await waitForThreeReady(mount.container, 'product-3d-canvas')
    expect(mount.container.textContent).not.toContain('3D preview unavailable')
    expect(recoveredHost.dataset.threeReady).toBe('true')
    expect(recoveredHost.dataset.threeMode).toBe('webgl')
    /** WebGL canvas rendered for the recovered `torus` mesh. */
    const recoveredCanvas = recoveredHost.querySelector('canvas')
    expect(recoveredCanvas).not.toBeNull()
    expect(recoveredCanvas!.width).toBeGreaterThan(0)
    expect(recoveredCanvas!.height).toBeGreaterThan(0)
    expect(outlet.get().entries).toHaveLength(1)
  })
})
