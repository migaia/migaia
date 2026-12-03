/**
 * Real Chromium regression tests for `graphics:sheen` hover preview visibility across first frame,
 * animated sweep samples (including ~1 s), WebGL2 and Canvas2D fallback, dark and light themes, and
 * `prefers-reduced-motion: reduce`.
 */
import { act, createElement, type ReactElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { GraphicsSheen, type IGraphicsSheenProps } from '../src/index.ts'
import sheenPartSpec from '../src/parts/sheen/index.tsx'

/** Active Chromium mount handle cleaned up after each test case. */
type ISheenMountHandle = {
  readonly container: HTMLDivElement
  readonly root: Root
}

/** RGB byte triplet in `0..255` representing the composited backdrop colour. */
type IRgbTriplet = readonly [number, number, number]

/** Pixel visibility metrics sampled from a rendered sheen canvas against its theme backdrop. */
type ISheenSampleMetrics = {
  readonly maxAlpha: number
  readonly minAlpha: number
  readonly maxContrast: number
  readonly litRatio: number
  readonly centroidX: number
}

/** Timestamps in seconds covering frame 0, 1 s hover capture, and wrap-around across one full cycle. */
const SAMPLE_TIMES_SEC = [0, 0.25, 0.5, 0.75, 1.0, 1.5, 1.79, 2.25, 2.75, 3.25] as const

/** Active React mounts disposed in `afterEach`. */
const activeMounts: ISheenMountHandle[] = []

/** Injected theme token stylesheet removed in `afterEach`. */
let themeStyleEl: HTMLStyleElement | null = null

/** Mutable clock backing the mocked `performance.now()` inside deterministic frame sampling. */
let mockedClockMs = 1000

/** Original `HTMLCanvasElement.prototype.getContext` saved while forcing Canvas2D fallback. */
const nativeGetContext = HTMLCanvasElement.prototype.getContext

/** Returns the mocked monotonic timestamp in milliseconds for deterministic frame sampling. */
function readMockedClockMs(): number {
  return mockedClockMs
}

/** Forces `getContext('webgl2')` to return `null` so `MaterialCanvasController` uses Canvas2D. */
function forceCanvas2dGetContext(
  this: HTMLCanvasElement,
  contextId: string,
  options?: unknown
): RenderingContext | null {
  if (contextId === 'webgl2') return null
  return Reflect.apply(nativeGetContext, this, [contextId, options]) as RenderingContext | null
}

/** Returns a mock `MediaQueryList` matching `(prefers-reduced-motion: reduce)`. */
function matchReducedMotionQuery(query: string): MediaQueryList {
  return {
    matches: query === '(prefers-reduced-motion: reduce)',
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false
  } as MediaQueryList
}

/** Injects normative dark and light theme CSS tokens onto `:root`. */
function installThemeStylesheet(): HTMLStyleElement {
  /** Style element holding dark and light theme custom properties. */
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

/** Resolves the active `--bg` CSS token on `:root` into an RGB byte triplet. */
function resolveBackdropRgb(): IRgbTriplet {
  /** Offscreen 1x1 canvas used to rasterize the active `--bg` CSS colour. */
  const probe = document.createElement('canvas')
  probe.width = 1
  probe.height = 1
  /** 2D context reading back the rasterized CSS colour. */
  const ctx = probe.getContext('2d', { willReadFrequently: true })
  if (ctx === null) return [0, 0, 0]
  /** Computed `--bg` custom property from the document root. */
  const bgCss = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  ctx.fillStyle = bgCss || '#000000'
  ctx.fillRect(0, 0, 1, 1)
  /** Single RGBA pixel read back from the probe canvas. */
  const pixel = ctx.getImageData(0, 0, 1, 1).data
  return [pixel[0] ?? 0, pixel[1] ?? 0, pixel[2] ?? 0]
}

/** Extracts `graphics:sheen`'s declared primary hover-preview example props. */
function readSheenExampleProps(): IGraphicsSheenProps {
  /** Declared example list on `graphics:sheen`. */
  const examples = sheenPartSpec.examples
  /** First example prop record used by the editor hover preview. */
  const first = Array.isArray(examples)
    ? (examples[0] as IGraphicsSheenProps | undefined)
    : undefined
  return (
    first ?? { active: true, intensity: 0.75, angle: 0.35, width: 320, height: 140, animate: true }
  )
}

/** Mounts a React tree into `document.body` inside `act`. */
function mountSheenNode(element: ReactElement): ISheenMountHandle {
  ;(globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT = true
  /** Host container appended to `document.body`. */
  const container = document.createElement('div')
  document.body.appendChild(container)
  /** React root managing the mounted preview node. */
  const root = createRoot(container)
  act(() => {
    root.render(element)
  })
  /** Tracked handle for automatic unmount cleanup. */
  const handle: ISheenMountHandle = { container, root }
  activeMounts.push(handle)
  return handle
}

/** Copies `canvas` into a 2D probe canvas and computes contrast and centroid metrics over `bgRgb`. */
function sampleCanvasMetrics(canvas: HTMLCanvasElement, bgRgb: IRgbTriplet): ISheenSampleMetrics {
  /** Backing bitmap width in device pixels. */
  const width = canvas.width
  /** Backing bitmap height in device pixels. */
  const height = canvas.height
  /** Offscreen 2D probe canvas receiving the rendered WebGL2 or Canvas2D bitmap. */
  const probe = document.createElement('canvas')
  probe.width = width
  probe.height = height
  /** 2D context used to read composited pixel bytes. */
  const ctx = probe.getContext('2d', { willReadFrequently: true })
  if (ctx === null || width === 0 || height === 0) {
    return { maxAlpha: 0, minAlpha: 0, maxContrast: 0, litRatio: 0, centroidX: -1 }
  }
  ctx.clearRect(0, 0, width, height)
  ctx.drawImage(canvas, 0, 0)
  /** Linear RGBA byte buffer across all bitmap pixels. */
  const data = ctx.getImageData(0, 0, width, height).data
  /** Total pixel count in the bitmap. */
  const totalPixels = width * height
  /** Maximum observed pixel alpha byte. */
  let maxAlpha = 0
  /** Minimum observed pixel alpha byte. */
  let minAlpha = 255
  /** Maximum per-channel RGB difference from the backdrop colour. */
  let maxContrast = 0
  /** Count of visibly illuminated pixels exceeding the contrast threshold. */
  let litPixels = 0
  /** Alpha-weighted horizontal coordinate sum for sweep movement detection. */
  let weightedX = 0
  /** Total alpha weight accumulated across all pixels. */
  let totalWeight = 0

  for (let i = 0; i < data.length; i += 4) {
    const r = data[i] ?? 0
    const g = data[i + 1] ?? 0
    const b = data[i + 2] ?? 0
    const a = data[i + 3] ?? 0
    if (a > maxAlpha) maxAlpha = a
    if (a < minAlpha) minAlpha = a
    const alphaNorm = a / 255
    const compR = r * alphaNorm + bgRgb[0] * (1 - alphaNorm)
    const compG = g * alphaNorm + bgRgb[1] * (1 - alphaNorm)
    const compB = b * alphaNorm + bgRgb[2] * (1 - alphaNorm)
    const contrast = Math.max(
      Math.abs(compR - bgRgb[0]),
      Math.abs(compG - bgRgb[1]),
      Math.abs(compB - bgRgb[2])
    )
    if (contrast > maxContrast) maxContrast = contrast
    if (contrast >= 14) litPixels += 1
    if (a > 0) {
      const px = (i / 4) % width
      weightedX += px * a
      totalWeight += a
    }
  }

  return {
    maxAlpha,
    minAlpha,
    maxContrast,
    litRatio: totalPixels > 0 ? litPixels / totalPixels : 0,
    centroidX: totalWeight > 0 ? weightedX / (totalWeight * width) : -1
  }
}

/** Re-renders `mount` at `elapsedSec` and samples the resulting sheen canvas pixels. */
function renderAndSampleAt(
  mount: ISheenMountHandle,
  canvas: HTMLCanvasElement,
  exampleProps: IGraphicsSheenProps,
  bgRgb: IRgbTriplet,
  elapsedSec: number
): ISheenSampleMetrics {
  mockedClockMs = 1000 + Math.round(elapsedSec * 1000)
  act(() => {
    mount.root.render(createElement(GraphicsSheen, { ...exampleProps, testId: 'sheen-preview' }))
  })
  return sampleCanvasMetrics(canvas, bgRgb)
}

/** Disposes a single mount handle and removes its DOM container. */
function disposeMount(handle: ISheenMountHandle): void {
  act(() => {
    handle.root.unmount()
  })
  handle.container.remove()
}

afterEach(() => {
  vi.restoreAllMocks()
  delete document.documentElement.dataset.theme
  if (themeStyleEl !== null) {
    themeStyleEl.remove()
    themeStyleEl = null
  }
  while (activeMounts.length > 0) {
    const handle = activeMounts.pop()
    if (handle !== undefined) disposeMount(handle)
  }
})

describe('graphics:sheen hover preview visibility', () => {
  it('shows a visible moving sheen on first frame and across the cycle including 1 s in WebGL2 dark theme', () => {
    themeStyleEl = installThemeStylesheet()
    document.documentElement.dataset.theme = 'dark'
    mockedClockMs = 1000
    vi.spyOn(performance, 'now').mockImplementation(readMockedClockMs)

    /** Declared hover-preview props from `graphics:sheen`. */
    const exampleProps = readSheenExampleProps()
    /** Resolved dark theme backdrop RGB triplet. */
    const bgRgb = resolveBackdropRgb()
    /** Mounted `GraphicsSheen` preview root. */
    const mount = mountSheenNode(
      createElement(GraphicsSheen, { ...exampleProps, testId: 'sheen-preview' })
    )
    /** Wrapper element carrying `data-graphics-mode` and `data-graphics-animating`. */
    const host = mount.container.querySelector<HTMLElement>('[data-testid="sheen-preview"]')!
    /** Rendered `<canvas>` element inside the sheen host. */
    const canvas = host.querySelector('canvas')!

    expect(host.dataset.graphicsMode).toBe('webgl2')
    expect(host.dataset.graphicsAnimating).toBe('true')

    /** Centroids collected across sampled frames to verify continuous horizontal sweep motion. */
    const centroids: number[] = []
    for (const sec of SAMPLE_TIMES_SEC) {
      const metrics = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, sec)
      expect(metrics.maxContrast, `dark webgl2 contrast at t=${sec}s`).toBeGreaterThanOrEqual(45)
      expect(metrics.litRatio, `dark webgl2 lit area at t=${sec}s`).toBeGreaterThanOrEqual(0.1)
      expect(
        metrics.minAlpha,
        `dark webgl2 keeps transparent background at t=${sec}s`
      ).toBeLessThan(30)
      centroids.push(metrics.centroidX)
    }

    /** Horizontal motion span observed across sampled animation frames. */
    const motionSpan = Math.max(...centroids) - Math.min(...centroids)
    expect(motionSpan, 'sheen sweep moves horizontally across frames').toBeGreaterThan(0.12)
  })

  it('shows a visible moving sheen in WebGL2 light theme on frame 0 and at 1 s', () => {
    themeStyleEl = installThemeStylesheet()
    document.documentElement.dataset.theme = 'light'
    mockedClockMs = 1000
    vi.spyOn(performance, 'now').mockImplementation(readMockedClockMs)

    /** Declared hover-preview props from `graphics:sheen`. */
    const exampleProps = readSheenExampleProps()
    /** Resolved light theme backdrop RGB triplet. */
    const bgRgb = resolveBackdropRgb()
    /** Mounted light-theme WebGL2 preview root. */
    const mount = mountSheenNode(
      createElement(GraphicsSheen, { ...exampleProps, testId: 'sheen-preview' })
    )
    /** Wrapper element confirming WebGL2 active mode. */
    const host = mount.container.querySelector<HTMLElement>('[data-testid="sheen-preview"]')!
    /** Rendered WebGL2 canvas element. */
    const canvas = host.querySelector('canvas')!

    expect(host.dataset.graphicsMode).toBe('webgl2')

    /** Frame-0 metrics in light theme WebGL2. */
    const firstFrame = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, 0)
    /** 1-second hover metrics in light theme WebGL2. */
    const oneSecFrame = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, 1.0)

    expect(firstFrame.maxContrast, 'light webgl2 contrast at t=0s').toBeGreaterThanOrEqual(45)
    expect(firstFrame.litRatio, 'light webgl2 lit area at t=0s').toBeGreaterThanOrEqual(0.1)
    expect(oneSecFrame.maxContrast, 'light webgl2 contrast at t=1s').toBeGreaterThanOrEqual(45)
    expect(oneSecFrame.litRatio, 'light webgl2 lit area at t=1s').toBeGreaterThanOrEqual(0.1)
    expect(Math.abs(oneSecFrame.centroidX - firstFrame.centroidX)).toBeGreaterThan(0.1)
  })

  it('shows a visible moving sheen in light theme and Canvas2D fallback at t=0 s and t=1 s', () => {
    themeStyleEl = installThemeStylesheet()
    document.documentElement.dataset.theme = 'light'
    mockedClockMs = 1000
    vi.spyOn(performance, 'now').mockImplementation(readMockedClockMs)
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
      forceCanvas2dGetContext as typeof HTMLCanvasElement.prototype.getContext
    )

    /** Declared hover-preview props from `graphics:sheen`. */
    const exampleProps = readSheenExampleProps()
    /** Resolved light theme backdrop RGB triplet. */
    const bgRgb = resolveBackdropRgb()
    /** Mounted Canvas2D fallback preview root. */
    const mount = mountSheenNode(
      createElement(GraphicsSheen, { ...exampleProps, testId: 'sheen-preview' })
    )
    /** Wrapper element verifying Canvas2D fallback mode. */
    const host = mount.container.querySelector<HTMLElement>('[data-testid="sheen-preview"]')!
    /** Rendered Canvas2D fallback canvas element. */
    const canvas = host.querySelector('canvas')!

    expect(host.dataset.graphicsMode).toBe('canvas2d')

    /** First-frame visibility metrics under Canvas2D light theme. */
    const firstFrame = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, 0)
    /** One-second visibility metrics under Canvas2D light theme. */
    const oneSecFrame = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, 1.0)

    expect(firstFrame.maxContrast, 'light canvas2d contrast at t=0s').toBeGreaterThanOrEqual(35)
    expect(firstFrame.litRatio, 'light canvas2d lit area at t=0s').toBeGreaterThanOrEqual(0.1)
    expect(oneSecFrame.maxContrast, 'light canvas2d contrast at t=1s').toBeGreaterThanOrEqual(35)
    expect(oneSecFrame.litRatio, 'light canvas2d lit area at t=1s').toBeGreaterThanOrEqual(0.1)
    expect(Math.abs(oneSecFrame.centroidX - firstFrame.centroidX)).toBeGreaterThan(0.05)
  })

  it('respects prefers-reduced-motion while rendering a visible static sheen on first frame', () => {
    themeStyleEl = installThemeStylesheet()
    document.documentElement.dataset.theme = 'dark'
    mockedClockMs = 1000
    vi.spyOn(performance, 'now').mockImplementation(readMockedClockMs)
    vi.spyOn(window, 'matchMedia').mockImplementation(matchReducedMotionQuery)

    /** Declared hover-preview props from `graphics:sheen`. */
    const exampleProps = readSheenExampleProps()
    /** Resolved dark theme backdrop RGB triplet. */
    const bgRgb = resolveBackdropRgb()
    /** Mounted reduced-motion preview root. */
    const mount = mountSheenNode(
      createElement(GraphicsSheen, { ...exampleProps, testId: 'sheen-preview' })
    )
    /** Wrapper element confirming reduced-motion static mode. */
    const host = mount.container.querySelector<HTMLElement>('[data-testid="sheen-preview"]')!
    /** Rendered canvas element inside the static sheen host. */
    const canvas = host.querySelector('canvas')!

    expect(host.dataset.graphicsReducedMotion).toBe('true')
    expect(host.dataset.graphicsAnimating).toBe('false')

    /** Initial static highlight metrics at t=0 s. */
    const frameZero = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, 0)
    /** Metrics sampled after advancing wall-clock time to 1 s under reduced motion. */
    const frameLater = renderAndSampleAt(mount, canvas, exampleProps, bgRgb, 1.0)

    expect(
      frameZero.maxContrast,
      'reduced motion static highlight contrast'
    ).toBeGreaterThanOrEqual(45)
    expect(frameZero.litRatio, 'reduced motion static highlight area').toBeGreaterThanOrEqual(0.1)
    expect(Math.abs(frameLater.centroidX - frameZero.centroidX)).toBeLessThan(0.005)
  })
})
