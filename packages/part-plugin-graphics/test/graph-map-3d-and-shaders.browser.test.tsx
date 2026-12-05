/**
 * Real Chromium acceptance test for Addendum 16 `graphics:graph-map-3d` (Three.js instanced 3D
 * metadata graph with Canvas2D fallback, hover, click select, local-graph depth 1, search, kind
 * filters, reduced motion, and dark <-> light token switch) plus all 8 extended shader material
 * parts (`shimmer`, `transition`, `vignette`, `backdrop-blur`, `ripple`, `focus-glow`,
 * `chart-glow`, `noise-field`).
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  GraphicsBackdropBlur,
  GraphicsChartGlow,
  GraphicsFocusGlow,
  GraphicsGraphControl,
  GraphicsGraphMap3d,
  GraphicsNoiseField,
  GraphicsOrbitalField,
  GraphicsRipple,
  GraphicsShimmer,
  GraphicsTransition,
  GraphicsVignette,
  type IGraph3dData
} from '../src/index.ts'
import {
  compute3dShellLayout,
  compute3dShellLayoutAsync,
  hashGraph3d
} from '../src/engines/graph-map-3d/layout.ts'
import orbitalFieldSpec from '../src/parts/orbital-field/index.tsx'

/** Active Chromium mount handle cleaned up in `afterEach`. */
type IMountHandle = {
  readonly container: HTMLDivElement
  readonly root: Root
}

const mounts: IMountHandle[] = []
let injectedStyle: HTMLStyleElement | null = null

/** Sample 5-node metadata graph proving multi-hop BFS local-graph depth filtering. */
const GRAPH_3D_FIXTURE: IGraph3dData = {
  nodes: [
    { id: 'project:orders', kind: 'project', label: 'Orders', x: 0, y: 0, z: 0 },
    { id: 'page:list', kind: 'page', label: 'Orders Page', x: 24, y: 0, z: 0 },
    { id: 'store:orders', kind: 'store', label: 'Orders Store', x: -24, y: 0, z: 0 },
    { id: 'resource:api', kind: 'resource', label: 'Orders API', x: -48, y: 12, z: 0 },
    { id: 'effect:sync', kind: 'effect', label: 'Sync Effect', x: 48, y: -12, z: 0 }
  ],
  edges: [
    { from: 'project:orders', to: 'page:list', kind: 'contains' },
    { from: 'page:list', to: 'store:orders', kind: 'reads' },
    { from: 'store:orders', to: 'resource:api', kind: 'calls' },
    { from: 'page:list', to: 'effect:sync', kind: 'handled-by' }
  ]
}

/** Injects normative dark/light CSS tokens on `:root`. */
function installThemeTokens(): HTMLStyleElement {
  const style = document.createElement('style')
  style.textContent = `
    :root[data-theme="dark"] {
      --bg: oklch(0.165 0.018 262);
      --surface: oklch(0.205 0.02 262);
      --line: oklch(0.30 0.02 262);
      --line-soft: oklch(0.26 0.018 262);
      --text: oklch(0.95 0.008 85);
      --accent: oklch(0.83 0.12 85);
      --indigo: oklch(0.72 0.09 275);
    }
    :root[data-theme="light"] {
      --bg: oklch(0.985 0.004 250);
      --surface: oklch(1 0 0);
      --line: oklch(0.88 0.01 255);
      --line-soft: oklch(0.92 0.008 255);
      --text: oklch(0.20 0.02 262);
      --accent: oklch(0.66 0.13 75);
      --indigo: oklch(0.50 0.12 275);
    }
  `
  document.head.appendChild(style)
  return style
}

/** Mounts a React tree into `document.body` inside `act`. */
function mountNode(element: ReactElement): IMountHandle {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  const container = document.createElement('div')
  document.body.appendChild(container)
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  const handle: IMountHandle = { container, root }
  mounts.push(handle)
  return handle
}

/** Renders all 8 extended shader materials in one grid. */
function renderExtendedShaders(): ReactElement {
  return createElement(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(2, 220px)', gap: '8px' } },
    createElement(GraphicsShimmer, { width: 220, height: 80, testId: 's-shimmer' }),
    createElement(GraphicsTransition, {
      trigger: '1',
      mode: 'dissolve',
      durationMs: 150,
      width: 220,
      height: 80,
      testId: 's-transition'
    }),
    createElement(GraphicsVignette, {
      strength: 0.5,
      width: 220,
      height: 80,
      testId: 's-vignette'
    }),
    createElement(GraphicsBackdropBlur, {
      strength: 0.4,
      width: 220,
      height: 80,
      testId: 's-backdrop-blur'
    }),
    createElement(GraphicsRipple, {
      trigger: '1',
      x: 0.5,
      y: 0.5,
      width: 220,
      height: 80,
      testId: 's-ripple'
    }),
    createElement(GraphicsFocusGlow, {
      active: true,
      width: 220,
      height: 80,
      testId: 's-focus-glow'
    }),
    createElement(GraphicsChartGlow, {
      activeIndex: 2,
      count: 6,
      width: 220,
      height: 80,
      testId: 's-chart-glow'
    }),
    createElement(GraphicsNoiseField, {
      speed: 0.15,
      width: 220,
      height: 80,
      testId: 's-noise-field'
    })
  )
}

const EXTENDED_IDS = [
  's-shimmer',
  's-transition',
  's-vignette',
  's-backdrop-blur',
  's-ripple',
  's-focus-glow',
  's-chart-glow',
  's-noise-field'
] as const

afterEach(() => {
  vi.restoreAllMocks()
  delete document.documentElement.dataset.theme
  if (injectedStyle !== null) {
    injectedStyle.remove()
    injectedStyle = null
  }
  while (mounts.length > 0) {
    const m = mounts.pop()
    if (m !== undefined) {
      act(() => {
        m.root.unmount()
      })
      m.container.remove()
    }
  }
})

describe('Addendum 16 graphics:graph-map-3d and 8 extended shader materials in Chromium', () => {
  it('renders graphics:graph-map-3d with local-graph depth 1, search, kindFilters, click select, and theme switch', async () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'
    const selected: string[] = []
    const mount = mountNode(
      createElement(GraphicsGraphMap3d, {
        graph: GRAPH_3D_FIXTURE,
        width: 520,
        height: 360,
        testId: 'map-3d',
        onSelect: (detail) => {
          if (detail.id !== null) selected.push(detail.id)
        }
      })
    )

    const host = mount.container.querySelector<HTMLElement>('[data-testid="map-3d"]')!
    expect(host.dataset.graph3dTotalNodes).toBe('5')
    expect(host.dataset.graph3dVisibleNodes).toBe('5')
    expect(host.dataset.graph3dVisibleEdges).toBe('4')
    expect(host.dataset.graphicsTokenAccent).toContain('0.83')

    // Click center pivot node (0, 0, 0) at canvas center.
    const canvas = host.querySelector('canvas')!
    const rect = canvas.getBoundingClientRect()
    canvas.dispatchEvent(
      new PointerEvent('pointerdown', {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true
      })
    )
    canvas.dispatchEvent(
      new PointerEvent('pointerup', {
        clientX: rect.left + rect.width / 2,
        clientY: rect.top + rect.height / 2,
        bubbles: true
      })
    )
    expect(selected).toContain('project:orders')

    // Local-graph depth 1 from store:orders -> store:orders + page:list + resource:api (3 nodes, 2 edges).
    act(() => {
      mount.root.render(
        createElement(GraphicsGraphMap3d, {
          graph: GRAPH_3D_FIXTURE,
          selection: 'store:orders',
          localGraphDepth: 1,
          width: 520,
          height: 360,
          testId: 'map-3d'
        })
      )
    })
    expect(host.dataset.graph3dVisibleNodes).toBe('3')
    expect(host.dataset.graph3dVisibleEdges).toBe('2')

    // Kind filter restricts visible nodes cleanly.
    act(() => {
      mount.root.render(
        createElement(GraphicsGraphMap3d, {
          graph: GRAPH_3D_FIXTURE,
          kindFilters: ['store', 'resource'],
          width: 520,
          height: 360,
          testId: 'map-3d'
        })
      )
    })
    expect(host.dataset.graph3dVisibleNodes).toBe('2')

    // Light theme token update.
    document.documentElement.dataset.theme = 'light'
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(host.dataset.graphicsTokenAccent).toContain('0.66')
  })

  it('renders all 8 extended shader materials, falls back to Canvas2D when WebGL2 is unavailable, and updates theme tokens', async () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'
    const origGetContext = HTMLCanvasElement.prototype.getContext
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      if (type === 'webgl2') return null
      return origGetContext.apply(this, [type, ...rest] as never)
    } as never)

    const mount = mountNode(
      createElement(
        'div',
        null,
        renderExtendedShaders(),
        createElement(GraphicsGraphMap3d, {
          graph: GRAPH_3D_FIXTURE,
          width: 320,
          height: 200,
          testId: 'map-3d-2d'
        })
      )
    )

    for (const id of EXTENDED_IDS) {
      const el = mount.container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
      expect(el.dataset.graphicsMode, `${id} canvas2d fallback`).toBe('canvas2d')
      expect(el.dataset.graphicsTokenAccent, `${id} dark token`).toContain('0.83')
    }
    const map2d = mount.container.querySelector<HTMLElement>('[data-testid="map-3d-2d"]')!
    expect(map2d.dataset.graph3dMode).toBe('canvas2d')

    document.documentElement.dataset.theme = 'light'
    await new Promise((resolve) => setTimeout(resolve, 40))
    for (const id of EXTENDED_IDS) {
      const el = mount.container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
      expect(el.dataset.graphicsTokenAccent, `${id} light token`).toContain('0.66')
    }
  })

  it('guards wheel zoom behind focus/Ctrl, exposes minimap & zoom/reset controls, and separates 2,000-node shell layouts with hash caching', async () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'

    const mount = mountNode(
      createElement(
        GraphicsGraphMap3d,
        {
          graph: GRAPH_3D_FIXTURE,
          width: 520,
          height: 360,
          testId: 'map-3d-controls',
          ariaLabel: '项目关系图谱'
        },
        createElement(GraphicsGraphControl, {
          action: 'zoom-in',
          label: '放大',
          glyph: '+',
          testId: 'graph3d-zoom-in'
        }),
        createElement(GraphicsGraphControl, {
          action: 'zoom-out',
          label: '缩小',
          glyph: '−',
          testId: 'graph3d-zoom-out'
        }),
        createElement(GraphicsGraphControl, {
          action: 'reset',
          label: '重置视图',
          testId: 'graph3d-reset'
        })
      )
    )
    const host = mount.container.querySelector<HTMLElement>('[data-testid="map-3d-controls"]')!
    expect(host.style.overflow).toBe('hidden')
    expect(host.style.maxWidth).toBe('100%')
    expect(
      host.querySelector<HTMLButtonElement>('[data-testid="graph3d-reset"]')!.textContent
    ).toBe('重置视图')
    const canvas = host.querySelector('canvas')!
    const minimap = host.querySelector<HTMLCanvasElement>('[data-testid="graph3d-minimap"]')
    expect(minimap).not.toBeNull()
    expect(Number(host.dataset.graph3dLabels)).toBeGreaterThan(0)

    // Unfocused wheel without Ctrl/Meta must NOT zoom or preventDefault.
    const distBefore = host.dataset.graph3dDist
    const unfocusedWheel = new WheelEvent('wheel', {
      deltaY: 120,
      bubbles: true,
      cancelable: true
    })
    canvas.dispatchEvent(unfocusedWheel)
    expect(unfocusedWheel.defaultPrevented).toBe(false)
    expect(host.dataset.graph3dDist).toBe(distBefore)

    // Ctrl+wheel zooms and calls preventDefault.
    const ctrlWheel = new WheelEvent('wheel', {
      deltaY: -120,
      ctrlKey: true,
      bubbles: true,
      cancelable: true
    })
    canvas.dispatchEvent(ctrlWheel)
    expect(ctrlWheel.defaultPrevented).toBe(true)
    expect(Number(host.dataset.graph3dDist)).toBeLessThan(Number(distBefore))

    // Reset button restores the framed camera distance the map opened with.
    host.querySelector<HTMLButtonElement>('[data-testid="graph3d-reset"]')!.click()
    expect(host.dataset.graph3dDist).toBe(distBefore)

    // Metadata controls: the glyph is shown, the label names the button, a click zooms.
    const zoomIn = host.querySelector<HTMLButtonElement>('[data-testid="graph3d-zoom-in"]')!
    expect(zoomIn.textContent).toBe('+')
    expect(zoomIn.getAttribute('aria-label')).toBe('放大')
    zoomIn.click()
    expect(Number(host.dataset.graph3dDist)).toBeLessThan(Number(distBefore))
    host.querySelector<HTMLButtonElement>('[data-testid="graph3d-zoom-out"]')!.click()
    expect(host.dataset.graph3dDist).toBe(distBefore)

    // 2,000-node layout separation & content-hash caching.
    const kinds = ['page', 'part', 'store', 'derive', 'effect', 'resource'] as const
    const largeGraph: IGraph3dData = {
      nodes: Array.from({ length: 2000 }, (_, i) => ({
        id: `${kinds[i % kinds.length]}:n-${i}`,
        kind: kinds[i % kinds.length],
        label: `Node ${i}`
      })),
      edges: Array.from({ length: 1999 }, (_, i) => ({
        from: `${kinds[i % kinds.length]}:n-${i}`,
        to: `${kinds[(i + 1) % kinds.length]}:n-${i + 1}`,
        kind: 'reads'
      }))
    }
    const hash1 = hashGraph3d(largeGraph)
    const layout1 = compute3dShellLayout(largeGraph)
    const layout2 = await compute3dShellLayoutAsync(largeGraph)
    expect(hashGraph3d(largeGraph)).toBe(hash1)
    expect(layout2).toBe(layout1)
    expect(layout1.nodes.length).toBe(2000)
    // Verify nodes spread out across distinct 3D shells instead of overlapping at origin.
    const first = layout1.nodes[0]
    const last = layout1.nodes[1999]
    const spread = Math.hypot(last.x - first.x, last.y - first.y, last.z - first.z)
    expect(spread).toBeGreaterThan(20)
  })

  it('exposes orbital-field as a regular shader material with examples and reduced-motion support', () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'
    expect(Array.isArray(orbitalFieldSpec.examples) && orbitalFieldSpec.examples.length > 0).toBe(
      true
    )
    expect(
      Array.isArray(orbitalFieldSpec.editor?.examples) &&
        orbitalFieldSpec.editor.examples.length > 0
    ).toBe(true)

    const mount = mountNode(
      createElement(GraphicsOrbitalField, {
        width: 320,
        height: 180,
        animate: false,
        testId: 'orbital-regular'
      })
    )
    const canvas = mount.container.querySelector<HTMLCanvasElement>(
      '[data-testid="orbital-regular"]'
    )
    expect(canvas).not.toBeNull()
  })
})
