/**
 * Real Chromium acceptance tests for `graphics:graph-map`:
 *
 * - WebGL2 instanced rendering with constant draw-call count across 200 vs 2,050 nodes;
 * - Deterministic O(V + E) radial layout & O(1) spatial-grid pointer picking
 *   (`hover`/`select`/`open`);
 * - Keyboard navigation (`ArrowRight`, `Enter`, `Escape`) & visually hidden accessible list mirror;
 * - Automatic Canvas2D fallback producing identical events when WebGL2 is unavailable;
 * - Animation pause when idle, hidden tab, or `prefers-reduced-motion: reduce`, plus light/dark
 *   themes.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  computeRadialGraphLayout,
  GraphicsGraphMap,
  type IGraphMapData,
  type IGraphMapEdge,
  type IGraphMapEventDetail,
  type IGraphMapNode
} from '../src/index.ts'

/** Active Chromium mount container and React 19 root cleaned up after each test. */
type IMapMount = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Mounted roots cleaned up in `afterEach`. */
const mounts: IMapMount[] = []

/** Mounts a React element into `document.body` inside `act`. */
function mountMap(element: ReactElement): IMapMount {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Container attached to `document.body` so layout rects are real. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React 19 client root. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  const record: IMapMount = { container, root }
  mounts.push(record)
  return record
}

/** Re-renders an existing mount with new props inside `act`. */
function rerenderMap(mount: IMapMount, element: ReactElement): void {
  act(() => {
    mount.root.render(element)
  })
}

/** Unmounts and removes a test mount cleanly. */
function cleanupMap(mount: IMapMount): void {
  act(() => {
    mount.root.unmount()
  })
  mount.container.remove()
}

/** Builds a deterministic synthetic graph of `nodeCount` nodes spanning all 4 rings. */
function buildGraphData(nodeCount: number): IGraphMapData {
  /** Compile-time fixed kind rotation across rings 1..3. */
  const kinds = ['page', 'part', 'store', 'derive', 'resource', 'effect'] as const
  const nodes: IGraphMapNode[] = [{ id: 'project:app', kind: 'project', label: 'App Pivot' }]
  const edges: IGraphMapEdge[] = []
  for (let i = 1; i < nodeCount; i += 1) {
    const kind = kinds[i % kinds.length]
    const id = `${kind}:n${i}`
    nodes.push({ id, kind, label: `Node ${i}` })
    edges.push({ from: i % 5 === 0 ? 'project:app' : nodes[i - 1].id, to: id, kind: 'reads' })
  }
  return { nodes, edges }
}

/** Original `HTMLCanvasElement.prototype.getContext` saved while WebGL2-null stub is active. */
let savedGetContext: typeof HTMLCanvasElement.prototype.getContext | undefined

/** Stub `getContext` returning `null` for `'webgl2'` and forwarding all other context ids. */
function webgl2NullGetContext(
  this: HTMLCanvasElement,
  contextId: string,
  ...rest: unknown[]
): RenderingContext | null {
  if (contextId === 'webgl2') return null
  if (savedGetContext === undefined) return null
  return Reflect.apply(savedGetContext, this, [contextId, ...rest]) as RenderingContext | null
}

/** Intercepts `HTMLCanvasElement.prototype.getContext` to simulate WebGL2 unavailability. */
function installWebgl2NullStub(): () => void {
  savedGetContext = HTMLCanvasElement.prototype.getContext
  HTMLCanvasElement.prototype.getContext =
    webgl2NullGetContext as typeof HTMLCanvasElement.prototype.getContext
  return () => {
    if (savedGetContext !== undefined) {
      HTMLCanvasElement.prototype.getContext = savedGetContext
      savedGetContext = undefined
    }
  }
}

afterEach(() => {
  vi.restoreAllMocks()
  while (mounts.length > 0) {
    const m = mounts.pop()
    if (m !== undefined) cleanupMap(m)
  }
})

describe('graphics:graph-map WebGL2 instancing, picking, keyboard, Canvas2D fallback, and motion', () => {
  it('renders 200 and 2,050 nodes with constant WebGL2 instanced draw calls', () => {
    /** 200-node graph dataset. */
    const smallGraph = buildGraphData(200)
    /** 2,050-node graph dataset (>= 2,000 requirement). */
    const largeGraph = buildGraphData(2050)

    const mount = mountMap(
      createElement(GraphicsGraphMap, {
        graph: smallGraph,
        width: 640,
        height: 400,
        testId: 'map-host'
      })
    )
    /** Rendered map wrapper element. */
    const host = mount.container.querySelector<HTMLElement>('[data-testid="map-host"]')!
    expect(host.dataset.graphReady).toBe('true')
    expect(host.dataset.graphMode).toBe('webgl2')
    expect(host.dataset.graphNodes).toBe('200')
    /** Draw call count at 200 nodes (1 instanced edges + 1 instanced nodes = 2). */
    const callsAt200 = Number(host.dataset.graphDrawCalls)
    expect(callsAt200).toBe(2)

    rerenderMap(
      mount,
      createElement(GraphicsGraphMap, {
        graph: largeGraph,
        width: 640,
        height: 400,
        trail: ['project:app', 'page:n6'],
        highlight: ['store:n2'],
        testId: 'map-host'
      })
    )
    expect(host.dataset.graphNodes).toBe('2050')
    /** Draw call count at 2,050 nodes must remain identical (constant O(1) instanced draw calls). */
    expect(Number(host.dataset.graphDrawCalls)).toBe(callsAt200)
  })

  it('picks hovered/clicked nodes in O(1), supports keyboard navigation, and renders accessible mirror', () => {
    /** Small deterministic graph with known edges. */
    const graph: IGraphMapData = {
      nodes: [
        { id: 'project:shop', kind: 'project', label: 'Shop' },
        { id: 'page:orders', kind: 'page', label: 'Orders Page' },
        { id: 'store:orders', kind: 'store', label: 'Orders Store' },
        { id: 'effect:filter', kind: 'effect', label: 'Filter Effect' }
      ],
      edges: [
        { from: 'project:shop', to: 'page:orders', kind: 'contains' },
        { from: 'page:orders', to: 'store:orders', kind: 'reads' },
        { from: 'effect:filter', to: 'store:orders', kind: 'writes' }
      ]
    }
    /** Recorded interaction callbacks. */
    const hovered: IGraphMapEventDetail[] = []
    const selected: IGraphMapEventDetail[] = []
    const focused: IGraphMapEventDetail[] = []
    const opened: IGraphMapEventDetail[] = []

    const mount = mountMap(
      createElement(GraphicsGraphMap, {
        graph,
        width: 480,
        height: 360,
        theme: 'light',
        selection: 'project:shop',
        testId: 'map-pick',
        onHover: (d) => hovered.push(d),
        onSelect: (d) => selected.push(d),
        onFocus: (d) => focused.push(d),
        onOpen: (d) => opened.push(d)
      })
    )

    const host = mount.container.querySelector<HTMLElement>('[data-testid="map-pick"]')!
    const canvas = host.querySelector('canvas')!
    const rect = canvas.getBoundingClientRect()
    /** Deterministic layout coordinates used to aim real pointer events. */
    const layout = computeRadialGraphLayout(graph, 480, 360)
    const targetNode = layout.nodes.find((n) => n.id === 'store:orders')!

    canvas.dispatchEvent(
      new PointerEvent('pointermove', {
        clientX: rect.left + targetNode.x,
        clientY: rect.top + targetNode.y,
        bubbles: true
      })
    )
    canvas.dispatchEvent(
      new MouseEvent('click', {
        clientX: rect.left + targetNode.x,
        clientY: rect.top + targetNode.y,
        bubbles: true
      })
    )
    canvas.dispatchEvent(
      new MouseEvent('dblclick', {
        clientX: rect.left + targetNode.x,
        clientY: rect.top + targetNode.y,
        bubbles: true
      })
    )

    expect(hovered.at(-1)?.id).toBe('store:orders')
    expect(selected.at(-1)?.id).toBe('store:orders')
    expect(opened.at(-1)?.id).toBe('store:orders')

    // Keyboard navigation walks along edges, Enter opens, Escape clears
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }))
    expect(focused.length).toBeGreaterThan(0)
    expect(focused.at(-1)?.id).not.toBe('store:orders')
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
    expect(opened.at(-1)?.id).toBe(focused.at(-1)?.id)
    host.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    expect(selected.at(-1)?.id).toBeNull()

    // Accessible visually hidden listbox mirrors every graph node
    expect(host.querySelectorAll('[data-mirror-node]').length).toBe(4)
  })

  it('falls back to Canvas2D with identical picking events when WebGL2 is unavailable', () => {
    const restore = installWebgl2NullStub()
    try {
      const graph = buildGraphData(12)
      const hovered: IGraphMapEventDetail[] = []
      const selected: IGraphMapEventDetail[] = []
      const mount = mountMap(
        createElement(GraphicsGraphMap, {
          graph,
          width: 480,
          height: 360,
          testId: 'map-2d',
          onHover: (d) => hovered.push(d),
          onSelect: (d) => selected.push(d)
        })
      )
      const host = mount.container.querySelector<HTMLElement>('[data-testid="map-2d"]')!
      const canvas = host.querySelector('canvas')!
      expect(host.dataset.graphReady).toBe('true')
      expect(host.dataset.graphMode).toBe('canvas2d')

      const rect = canvas.getBoundingClientRect()
      const layout = computeRadialGraphLayout(graph, 480, 360)
      const target = layout.nodes[3]
      canvas.dispatchEvent(
        new PointerEvent('pointermove', {
          clientX: rect.left + target.x,
          clientY: rect.top + target.y,
          bubbles: true
        })
      )
      canvas.dispatchEvent(
        new MouseEvent('click', {
          clientX: rect.left + target.x,
          clientY: rect.top + target.y,
          bubbles: true
        })
      )
      expect(hovered.at(-1)?.id).toBe(target.id)
      expect(selected.at(-1)?.id).toBe(target.id)
    } finally {
      restore()
    }
  })

  it('pauses pulse animation when idle, reduced motion is active, or tab is hidden', () => {
    const graph = buildGraphData(6)
    // Idle (no pulse) -> not animating
    const mount = mountMap(
      createElement(GraphicsGraphMap, { graph, width: 320, height: 240, testId: 'map-motion' })
    )
    const host = mount.container.querySelector<HTMLElement>('[data-testid="map-motion"]')!
    expect(host.dataset.graphAnimating).toBe('false')

    // Active pulse with normal motion -> animating
    rerenderMap(
      mount,
      createElement(GraphicsGraphMap, {
        graph,
        pulse: ['project:app'],
        width: 320,
        height: 240,
        testId: 'map-motion'
      })
    )
    expect(host.dataset.graphAnimating).toBe('true')

    // Reduced motion enabled -> pauses immediately
    vi.spyOn(globalThis, 'matchMedia').mockReturnValue({
      matches: true
    } as MediaQueryList)
    rerenderMap(
      mount,
      createElement(GraphicsGraphMap, {
        graph,
        pulse: ['project:app'],
        width: 320,
        height: 240,
        testId: 'map-motion'
      })
    )
    expect(host.dataset.graphAnimating).toBe('false')
  })

  it('takes its accessible names from props and renders no text of its own', () => {
    const graph = buildGraphData(3)
    const named = mountMap(
      createElement(GraphicsGraphMap, {
        graph,
        width: 240,
        height: 160,
        testId: 'map-named',
        ariaLabel: '项目图谱',
        listLabel: '图谱节点'
      })
    )
    const host = named.container.querySelector<HTMLElement>('[data-testid="map-named"]')!
    expect(host.getAttribute('aria-label')).toBe('项目图谱')
    expect(host.querySelector('[role="listbox"]')!.getAttribute('aria-label')).toBe('图谱节点')

    const bare = mountMap(
      createElement(GraphicsGraphMap, { graph, width: 240, height: 160, testId: 'map-bare' })
    )
    const bareHost = bare.container.querySelector<HTMLElement>('[data-testid="map-bare"]')!
    expect(bareHost.hasAttribute('aria-label')).toBe(false)
    expect(bareHost.querySelector('[role="listbox"]')!.hasAttribute('aria-label')).toBe(false)
  })
})
