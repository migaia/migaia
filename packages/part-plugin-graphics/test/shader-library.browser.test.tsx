/**
 * Real Chromium acceptance test for all 10 token-bound GPU shader material parts in
 * `@migaia/part-plugin-graphics`: verifies WebGL2 render, Canvas2D fallback (`webgl2 -> null`),
 * `prefers-reduced-motion: reduce` static mode, hidden-document scheduler pause, and dynamic theme
 * token colour update on dark <-> light switch.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  frames,
  GraphicsDotGrid,
  GraphicsGradientField,
  GraphicsGrain,
  GraphicsGraphMap,
  GraphicsPivotGlow,
  GraphicsPulse,
  GraphicsRadialMap,
  GraphicsSheen,
  GraphicsStarField,
  GraphicsTrail,
  type IGraphMapData
} from '../src/index.ts'

/** Active Chromium mount handle cleaned up in `afterEach`. */
type IMountHandle = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Active mounts for deterministic cleanup. */
const mounts: IMountHandle[] = []

/** Sample project graph rendered by `graphics:graph-map`. */
const SAMPLE_GRAPH: IGraphMapData = {
  nodes: [
    { id: 'proj', kind: 'project', label: 'Orders' },
    { id: 'page:home', kind: 'page', label: 'Home' },
    { id: 'store:orders', kind: 'store', label: 'Orders Store' }
  ],
  edges: [
    { from: 'proj', to: 'page:home', kind: 'contains' },
    { from: 'page:home', to: 'store:orders', kind: 'reads' }
  ]
}

/** Injects normative dark/light CSS custom properties on `:root` for token-switch verification. */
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

/** Renders all 10 shader material parts in one grid. */
function renderAllTenMaterials(): ReactElement {
  return createElement(
    'div',
    { style: { display: 'grid', gridTemplateColumns: 'repeat(2, 240px)', gap: '8px' } },
    createElement(GraphicsStarField, {
      density: 20,
      depth: 0.6,
      twinkle: 0.5,
      width: 240,
      height: 120,
      testId: 'm-star-field'
    }),
    createElement(GraphicsRadialMap, {
      rings: 4,
      nodes: 8,
      dimmed: false,
      width: 240,
      height: 120,
      testId: 'm-radial-map'
    }),
    createElement(GraphicsTrail, {
      speed: 0.25,
      showHuman: true,
      width: 240,
      height: 120,
      testId: 'm-trail'
    }),
    createElement(GraphicsPivotGlow, {
      x: 0.5,
      y: 0.5,
      radius: 0.45,
      intensity: 0.25,
      width: 240,
      height: 120,
      testId: 'm-pivot-glow'
    }),
    createElement(GraphicsGrain, {
      opacity: 0.06,
      scale: 1,
      width: 240,
      height: 120,
      testId: 'm-grain'
    }),
    createElement(GraphicsSheen, {
      active: true,
      intensity: 0.2,
      width: 240,
      height: 120,
      testId: 'm-sheen'
    }),
    createElement(GraphicsGradientField, {
      speed: 0.15,
      intensity: 0.22,
      width: 240,
      height: 120,
      testId: 'm-gradient-field'
    }),
    createElement(GraphicsDotGrid, {
      snapStep: 8,
      dotRadius: 1.1,
      width: 240,
      height: 120,
      testId: 'm-dot-grid'
    }),
    createElement(GraphicsPulse, {
      trigger: '1',
      x: 0.5,
      y: 0.5,
      durationMs: 600,
      width: 240,
      height: 120,
      testId: 'm-pulse'
    }),
    createElement(GraphicsGraphMap, {
      graph: SAMPLE_GRAPH,
      width: 240,
      height: 120,
      testId: 'm-graph-map'
    })
  )
}

/** Canonical test IDs for all 10 shader material parts. */
const ALL_TEST_IDS = [
  'm-star-field',
  'm-radial-map',
  'm-trail',
  'm-pivot-glow',
  'm-grain',
  'm-sheen',
  'm-gradient-field',
  'm-dot-grid',
  'm-pulse',
  'm-graph-map'
] as const

let injectedStyle: HTMLStyleElement | null = null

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

describe('10-part GPU shader material library in real Chromium', () => {
  it('renders all 10 parts cleanly and updates token colours on dark <-> light switch', async () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'
    const mount = mountNode(renderAllTenMaterials())

    for (const id of ALL_TEST_IDS) {
      const el = mount.container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
      expect(el, id).not.toBeNull()
      const canvas = el.querySelector('canvas')!
      expect(canvas.width, `${id} width`).toBeGreaterThan(0)
      expect(canvas.height, `${id} height`).toBeGreaterThan(0)
      expect(el.dataset.graphicsTokenAccent, `${id} dark accent`).toContain('0.83')
      expect(el.dataset.graphicsTokenBg, `${id} dark bg`).toContain('0.165')
    }

    // Toggle to light theme and confirm every part updates its token colours via MutationObserver.
    document.documentElement.dataset.theme = 'light'
    await new Promise((resolve) => setTimeout(resolve, 40))

    for (const id of ALL_TEST_IDS) {
      const el = mount.container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
      expect(el.dataset.graphicsTokenAccent, `${id} light accent`).toContain('0.66')
      expect(el.dataset.graphicsTokenBg, `${id} light bg`).toContain('0.985')
    }
  })

  it('falls back seamlessly to Canvas2D for all 10 parts when WebGL2 is unavailable', () => {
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

    const mount = mountNode(renderAllTenMaterials())
    for (const id of ALL_TEST_IDS) {
      const el = mount.container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
      const mode = el.dataset.graphicsMode ?? el.dataset.graphMode
      expect(mode, `${id} fallback mode`).toBe('canvas2d')
    }
  })

  it('keeps drawing on Canvas2D after the browser takes its WebGL2 context away', async () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'
    const mount = mountNode(
      createElement(GraphicsStarField, { width: 240, height: 120, testId: 'lost-star-field' })
    )
    /** Material host whose WebGL2 context the browser reclaims, as it does past its context cap. */
    const el = mount.container.querySelector<HTMLElement>('[data-testid="lost-star-field"]')!
    expect(el.dataset.graphicsMode).toBe('webgl2')
    el.querySelector('canvas')!
      .getContext('webgl2')!
      .getExtension('WEBGL_lose_context')!
      .loseContext()
    await new Promise((resolve) => setTimeout(resolve, 80))
    expect(el.dataset.graphicsMode).toBe('canvas2d')
    /**
     * Canvases the host still shows; the lost WebGL2 canvas must not stay on screen as a blank
     * tile.
     */
    const shown = [...el.querySelectorAll('canvas')].filter(
      (canvas) => getComputedStyle(canvas).display !== 'none'
    )
    expect(shown).toHaveLength(1)
    expect(shown[0]!.getContext('2d')).not.toBeNull()
    expect(shown[0]!.width).toBeGreaterThan(0)
  })

  it('stays static under prefers-reduced-motion: reduce and pauses shared scheduler when hidden', async () => {
    injectedStyle = installThemeTokens()
    document.documentElement.dataset.theme = 'dark'
    vi.spyOn(window, 'matchMedia').mockImplementation(
      (query: string) =>
        ({
          matches: query === '(prefers-reduced-motion: reduce)',
          media: query,
          onchange: null,
          addListener: () => {},
          removeListener: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => false
        }) as MediaQueryList
    )

    const mount = mountNode(renderAllTenMaterials())
    for (const id of ALL_TEST_IDS) {
      const el = mount.container.querySelector<HTMLElement>(`[data-testid="${id}"]`)!
      const animating = el.dataset.graphicsAnimating ?? el.dataset.graphAnimating ?? 'false'
      expect(animating, `${id} static under reduced motion`).toBe('false')
    }

    // Verify shared FrameScheduler pauses when document.visibilityState is 'hidden'.
    vi.restoreAllMocks()
    const visibilitySpy = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    const ticksBefore = frames.ticks
    const unsub = frames.subscribe(() => {})
    await new Promise((resolve) => setTimeout(resolve, 40))
    expect(frames.ticks).toBe(ticksBefore)
    unsub()
    visibilitySpy.mockRestore()
  })
})
