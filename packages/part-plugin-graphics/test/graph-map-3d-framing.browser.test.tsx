/**
 * Real Chromium checks of how the 3D graph map frames its nodes: it fits the cell it is laid out
 * in, keeps the user's zoom across a re-render that changes nothing, and flies to a node selected
 * from outside while the whole graph shows, in the same frame time at a low frame rate.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import * as THREE from 'three'
import { afterEach, describe, expect, it } from 'vitest'
import { GraphicsGraphMap3d, type IGraph3dData } from '../src/index.ts'

/** Active Chromium mount handle cleaned up in `afterEach`. */
type IMountHandle = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** Active mounts for deterministic cleanup. */
const mounts: IMountHandle[] = []

/** A graph 600 units wide, so its frame stands farther back than the closest view. */
const WIDE_GRAPH: IGraph3dData = {
  nodes: [
    { id: 'page:mid', kind: 'page', label: 'Mid', x: 0, y: 0, z: 0 },
    { id: 'store:east', kind: 'store', label: 'East', x: 300, y: 0, z: 0 },
    { id: 'store:west', kind: 'store', label: 'West', x: -300, y: 0, z: 0 }
  ],
  edges: [
    { from: 'page:mid', to: 'store:east', kind: 'reads' },
    { from: 'page:mid', to: 'store:west', kind: 'reads' }
  ]
}

/** Mounts a React tree into `document.body` inside `act`. */
function mountNode(element: ReactElement): IMountHandle {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Container the tree renders into. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React root of the mount. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  /** Handle kept for cleanup. */
  const handle: IMountHandle = { container, root }
  mounts.push(handle)
  return handle
}

/** Resolves after `ms` milliseconds. */
function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/** Camera distance the map host with test id `testId` reports. */
function distOf(mount: IMountHandle, testId: string): number {
  return Number(
    mount.container.querySelector<HTMLElement>(`[data-testid="${testId}"]`)!.dataset.graph3dDist
  )
}

/** The browser's own `requestAnimationFrame`, restored after a test drives frames by hand. */
const nativeFrame = globalThis.requestAnimationFrame
/** The browser's own `cancelAnimationFrame`, restored with `nativeFrame`. */
const nativeCancel = globalThis.cancelAnimationFrame

/**
 * Frames driven by the test: each frame request waits here until `runFrame` hands it a frame time.
 * Frame times then do not depend on how fast the machine runs the test.
 */
class ManualFrames {
  /** Callbacks waiting for the next frame, by request id. */
  readonly #queued = new Map<number, FrameRequestCallback>()
  /** Last request id handed out. */
  #lastId = 0

  /** Routes `requestAnimationFrame` and `cancelAnimationFrame` through this queue. */
  install(): void {
    globalThis.requestAnimationFrame = (callback) => this.#request(callback)
    globalThis.cancelAnimationFrame = (id) => this.#queued.delete(id)
  }

  /** Runs every callback waiting now with frame time `time`, in request order. */
  runFrame(time: number): void {
    /** Callbacks due in this frame; requests they make wait for the next one. */
    const due = [...this.#queued.values()]
    this.#queued.clear()
    for (const callback of due) callback(time)
  }

  /** Queues `callback` and answers its request id. */
  #request(callback: FrameRequestCallback): number {
    this.#lastId += 1
    this.#queued.set(this.#lastId, callback)
    return this.#lastId
  }
}

afterEach(() => {
  globalThis.requestAnimationFrame = nativeFrame
  globalThis.cancelAnimationFrame = nativeCancel
  while (mounts.length > 0) {
    /** Mount to tear down. */
    const m = mounts.pop()!
    act(() => {
      m.root.unmount()
    })
    m.container.remove()
  }
})

describe('3D graph map framing in Chromium', () => {
  it('fits the cell the map is laid out in, not its fallback size', () => {
    /** The same graph in a tall cell without a size prop, and in a wide one. */
    const mount = mountNode(
      createElement(
        'div',
        null,
        createElement(
          'div',
          { style: { width: '240px', height: '480px' } },
          createElement(GraphicsGraphMap3d, { graph: WIDE_GRAPH, testId: 'map-tall' })
        ),
        createElement(GraphicsGraphMap3d, {
          graph: WIDE_GRAPH,
          width: 480,
          height: 240,
          testId: 'map-wide'
        })
      )
    )
    // A 600-unit-wide graph needs more distance to fit a 240-wide cell than a 480-wide one.
    expect(distOf(mount, 'map-tall')).toBeGreaterThan(distOf(mount, 'map-wide'))
  })

  it('fits the graph again when its cell changes size', async () => {
    /** Cell of `width` pixels holding the map. */
    const element = (width: number): ReactElement =>
      createElement(
        'div',
        { style: { width: `${width}px`, height: '360px' } },
        createElement(GraphicsGraphMap3d, { graph: WIDE_GRAPH, testId: 'map-cell' })
      )
    const mount = mountNode(element(720))
    /** Distance in the wide cell. */
    const wide = distOf(mount, 'map-cell')
    act(() => {
      mount.root.render(element(300))
    })
    await expect.poll(() => distOf(mount, 'map-cell')).toBeGreaterThan(wide)
  })

  it('redraws at the new size when the same update narrows the cell and frames again', async () => {
    /** Cell of `width` pixels holding the map of the given kinds. */
    const element = (width: number, kindFilters: readonly string[]): ReactElement =>
      createElement(
        'div',
        { style: { width: `${width}px`, height: '360px' } },
        createElement(GraphicsGraphMap3d, { graph: WIDE_GRAPH, kindFilters, testId: 'map-narrow' })
      )
    const mount = mountNode(element(720, ['page', 'store']))
    act(() => {
      mount.root.render(element(300, ['store']))
    })
    /** Width over height of the scene canvas's own pixels. */
    const shape = (): number => {
      const canvas = mount.container.querySelector('canvas')!
      return canvas.width / canvas.height
    }
    await expect.poll(shape).toBeCloseTo(300 / 360, 2)
  })

  it('selects the node drawn under the pointer', () => {
    const mount = mountNode(
      createElement(GraphicsGraphMap3d, {
        graph: WIDE_GRAPH,
        width: 720,
        height: 360,
        testId: 'map-pick'
      })
    )
    /** Map host. */
    const host = mount.container.querySelector<HTMLElement>('[data-testid="map-pick"]')!
    /** Camera as the scene sets it up: 45° field, opening orbit angles, looking at the middle. */
    const camera = new THREE.PerspectiveCamera(45, 2, 0.1, 4000)
    const [yaw, pitch, dist] = [0.45, 0.28, distOf(mount, 'map-pick')]
    camera.position.set(
      Math.sin(yaw) * Math.cos(pitch) * dist,
      Math.sin(pitch) * dist,
      Math.cos(yaw) * Math.cos(pitch) * dist
    )
    camera.lookAt(0, 0, 0)
    camera.updateMatrixWorld()
    /** Canvas the pointer acts on. */
    const canvas = host.querySelector('canvas')!
    const rect = canvas.getBoundingClientRect()
    /** Node selected after a click on each drawn node. */
    const picked = WIDE_GRAPH.nodes.map((node) => {
      const at = new THREE.Vector3(node.x, node.y, node.z).project(camera)
      const pointer = {
        clientX: rect.left + ((at.x + 1) / 2) * rect.width,
        clientY: rect.top + ((1 - at.y) / 2) * rect.height,
        button: 0,
        pointerId: 1,
        bubbles: true
      }
      canvas.dispatchEvent(new PointerEvent('pointerdown', pointer))
      canvas.dispatchEvent(new PointerEvent('pointerup', pointer))
      return host.dataset.graph3dSelected
    })
    expect(picked).toEqual(['page:mid', 'store:east', 'store:west'])
  })

  it('keeps the zoom across a re-render with the same filters', async () => {
    /** Map element with a freshly built, equal filter list on every render. */
    const element = (): ReactElement =>
      createElement(GraphicsGraphMap3d, {
        graph: WIDE_GRAPH,
        width: 520,
        height: 360,
        kindFilters: ['page', 'store'],
        testId: 'map-zoom'
      })
    const mount = mountNode(element())
    /** Distance of the opening frame. */
    const framed = distOf(mount, 'map-zoom')
    mount.container
      .querySelector('[data-testid="map-zoom"] canvas')!
      .dispatchEvent(
        new WheelEvent('wheel', { deltaY: -400, ctrlKey: true, bubbles: true, cancelable: true })
      )
    /** Distance after the user zoomed in. */
    const zoomed = distOf(mount, 'map-zoom')
    expect(zoomed).toBeLessThan(framed)
    act(() => {
      mount.root.render(element())
    })
    await wait(600)
    expect(distOf(mount, 'map-zoom')).toBe(zoomed)
  })

  it('flies to a node selected from outside while the whole graph shows', async () => {
    /** Map element showing the whole graph with `selection` selected. */
    const element = (selection?: string): ReactElement =>
      createElement(GraphicsGraphMap3d, {
        graph: WIDE_GRAPH,
        width: 520,
        height: 360,
        selection,
        testId: 'map-fly'
      })
    const mount = mountNode(element())
    expect(distOf(mount, 'map-fly')).toBeGreaterThan(115)
    act(() => {
      mount.root.render(element('store:east'))
    })
    await expect.poll(() => distOf(mount, 'map-fly'), { timeout: 4000 }).toBe(115)
  })

  it('shows the whole graph again when the selection is cleared', async () => {
    /** Map element showing the whole graph with `selection` selected. */
    const element = (selection?: string): ReactElement =>
      createElement(GraphicsGraphMap3d, {
        graph: WIDE_GRAPH,
        width: 520,
        height: 360,
        selection,
        testId: 'map-clear'
      })
    const mount = mountNode(element())
    /** Distance of the opening frame. */
    const framed = distOf(mount, 'map-clear')
    act(() => {
      mount.root.render(element('store:east'))
    })
    await expect.poll(() => distOf(mount, 'map-clear'), { timeout: 4000 }).toBe(115)
    act(() => {
      mount.root.render(element())
    })
    await expect.poll(() => distOf(mount, 'map-clear'), { timeout: 4000 }).toBe(framed)
  })

  it('flies to the node within a second at four frames a second', () => {
    /** Frames the test hands out, four a second. */
    const frames = new ManualFrames()
    frames.install()
    /** Map element showing the whole graph with `selection` selected. */
    const element = (selection?: string): ReactElement =>
      createElement(GraphicsGraphMap3d, {
        graph: WIDE_GRAPH,
        width: 520,
        height: 360,
        selection,
        testId: 'map-slow'
      })
    const mount = mountNode(element())
    act(() => {
      mount.root.render(element('store:east'))
    })
    expect(distOf(mount, 'map-slow')).toBeGreaterThan(115)
    // At 60 frames a second the flight takes under a second; it must not take longer at 4. The
    // frames run at 0, 250, 500, 750 and 1000 ms of frame time, however slow the machine is.
    for (let time = 0; time <= 1000; time += 250) frames.runFrame(time)
    expect(distOf(mount, 'map-slow')).toBe(115)
  })
})
