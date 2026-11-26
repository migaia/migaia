/**
 * Acceptance tests for chart adapter bundle isolation (ECharts-only page excludes Vega and other
 * unused chart libraries) and graphics rendering (`shader@1` and `scene@1`).
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { build as viteBuild } from 'vite'
import { afterEach, describe, expect, it } from 'vitest'
import {
  buildGraph,
  checkProject,
  generate,
  scanProject,
  type IGenerateTarget
} from '@migaia/part-host'

/** Minimal JSDOM environment harness for mounting canvas-based graphics parts. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly window: Window & typeof globalThis
  readonly drawCalls: string[]
  readonly cleanup: () => void
}

/** Workspace require scoped to load JSDOM without modifying package manifests. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Temporary directories cleaned up after each test. */
const tempDirs: string[] = []
/** Active DOM harnesses cleaned up after each test. */
const activeHarnesses: IDomHarness[] = []

afterEach(() => {
  while (activeHarnesses.length > 0) activeHarnesses.pop()?.cleanup()
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()
    if (dir !== undefined) rmSync(dir, { recursive: true, force: true })
  }
})

/** Loads the built React codegen target from `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built React target file URL. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/index.js')
  ).href
  /** Imported target module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** No-op gradient stub returned by `createLinearGradient` (avoids nested callback). */
const NOOP_GRADIENT = {
  addColorStop(): void {}
}

/** Module-level `requestAnimationFrame` shim for JSDOM without nested callbacks. */
function scheduleTestRaf(cb: FrameRequestCallback): number {
  return setTimeout(() => cb(Date.now()), 0) as unknown as number
}

/** Fixed bounding box returned by stubbed canvas elements in JSDOM. */
function fixedCanvasRect(): DOMRect {
  return {
    left: 0,
    top: 0,
    width: 320,
    height: 200,
    right: 320,
    bottom: 200,
    x: 0,
    y: 0,
    toJSON: () => ({})
  } as DOMRect
}

/** Creates a minimal stub 2D canvas context recording drawing operations. */
function createStubCanvas2dContext(drawCalls: string[]): Record<string, unknown> {
  return {
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    createLinearGradient: () => NOOP_GRADIENT,
    setTransform: () => {
      drawCalls.push('setTransform')
    },
    fillRect: () => {
      drawCalls.push('fillRect')
    },
    strokeRect: () => {
      drawCalls.push('strokeRect')
    },
    beginPath: () => {
      drawCalls.push('beginPath')
    },
    arc: () => {
      drawCalls.push('arc')
    },
    moveTo: () => {},
    lineTo: () => {},
    fill: () => {
      drawCalls.push('fill')
    },
    stroke: () => {
      drawCalls.push('stroke')
    },
    fillText: () => {
      drawCalls.push('fillText')
    }
  }
}

/** Creates a JSDOM harness with stubbed canvas 2D context for shader and scene rendering tests. */
function createGraphicsDomHarness(): IDomHarness {
  /** JSDOM module constructor. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => {
      readonly window: Window & typeof globalThis
    }
  }
  /** Recorded canvas 2D draw operations. */
  const drawCalls: string[] = []
  /** Stubbed 2D canvas context returned by `canvas.getContext('2d')`. */
  const stub2d = createStubCanvas2dContext(drawCalls)
  /** Isolated JSDOM instance. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', {
    url: 'http://localhost/'
  })
  /** Stub canvas context provider: returns null for WebGL2 and stub2d for 2D. */
  Object.defineProperty(dom.window.HTMLCanvasElement.prototype, 'getContext', {
    configurable: true,
    value: (kind: string) => (kind === '2d' ? stub2d : null)
  })
  /** Previous globals restored on cleanup. */
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    HTMLCanvasElement: globalThis.HTMLCanvasElement,
    MouseEvent: globalThis.MouseEvent,
    requestAnimationFrame: globalThis.requestAnimationFrame,
    cancelAnimationFrame: globalThis.cancelAnimationFrame,
    actEnv: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    HTMLCanvasElement: dom.window.HTMLCanvasElement,
    MouseEvent: dom.window.MouseEvent,
    requestAnimationFrame: scheduleTestRaf,
    cancelAnimationFrame: (id: number) => clearTimeout(id),
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Root DOM container. */
  const container = dom.window.document.getElementById('root') as HTMLDivElement
  /** React 19 root mounted onto `container`. */
  const root = createRoot(container)
  return {
    container,
    root,
    window: dom.window,
    drawCalls,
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
        MouseEvent: prev.MouseEvent,
        requestAnimationFrame: prev.requestAnimationFrame,
        cancelAnimationFrame: prev.cancelAnimationFrame,
        IS_REACT_ACT_ENVIRONMENT: prev.actEnv
      })
    }
  }
}

describe('generated charts isolation and graphics rendering', () => {
  it('excludes Vega and unused chart adapters from a production bundle using only ECharts', async () => {
    /** Temporary project enabling all chart plugins but placing only `chart-echarts:chart`. */
    const projectDir = mkdtempSync(join(tmpdir(), 'part-chart-echarts-only-'))
    tempDirs.push(projectDir)
    /** Workspace plugin roots for all four chart adapters. */
    const echartsPlugin = resolve(import.meta.dirname, '../src/echarts')
    const vegaPlugin = resolve(import.meta.dirname, '../src/vega')
    const lightweightPlugin = resolve(import.meta.dirname, '../src/lightweight')
    const rechartsPlugin = resolve(import.meta.dirname, '../src/recharts')

    writeFileSync(
      join(projectDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'echarts-only' })
    )
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ${JSON.stringify([echartsPlugin, vegaPlugin, lightweightPlugin, rechartsPlugin])} })\n`
    )
    mkdirSync(join(projectDir, 'pages'), { recursive: true })
    writeFileSync(
      join(projectDir, 'pages', 'revenue.json'),
      JSON.stringify(
        {
          id: 'revenue',
          route: '/',
          root: {
            id: 'rev-chart',
            part: 'chart-echarts:chart',
            props: {
              title: 'Daily GMV',
              height: 280,
              option: {
                xAxis: { type: 'category', data: ['Mon', 'Tue'] },
                yAxis: { type: 'value' },
                series: [{ type: 'line', data: [120, 240] }]
              }
            }
          }
        },
        null,
        2
      )
    )

    /** Scanned project and dependency graph. */
    const project = await scanProject(projectDir)
    const graph = buildGraph(project)
    expect(graph.problems).toEqual([])
    expect(checkProject(project).filter((f) => f.level === 'error')).toEqual([])

    /** Generate production TSX into `.generated`. */
    const outDir = join(projectDir, '.generated')
    const target = await loadReactTarget()
    generate(project, graph, { outDir, dev: false }, target)

    /** Production Vite bundle built from the generated `revenue.tsx` page. */
    const bundleResult = await viteBuild({
      root: projectDir,
      mode: 'production',
      logLevel: 'silent',
      resolve: {
        alias: {
          '@migaia/part-plugin-chart/echarts/parts/chart': resolve(
            import.meta.dirname,
            '../dist/echarts/parts/chart/index.js'
          ),
          '@migaia/part-plugin-chart/vega/parts/chart': resolve(
            import.meta.dirname,
            '../dist/vega/parts/chart/index.js'
          ),
          '@migaia/part-plugin-chart/lightweight/parts/chart': resolve(
            import.meta.dirname,
            '../dist/lightweight/parts/chart/index.js'
          ),
          '@migaia/part-plugin-chart/recharts/parts/chart': resolve(
            import.meta.dirname,
            '../dist/recharts/parts/chart/index.js'
          )
        }
      },
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(outDir, 'pages', 'revenue.tsx'),
          formats: ['es'],
          fileName: 'revenue'
        },
        rollupOptions: {
          external: [
            /^react(\/.*)?$/,
            /^react-dom(\/.*)?$/,
            'echarts',
            'vega',
            'vega-lite',
            'vega-embed',
            'lightweight-charts',
            'recharts',
            /^@migaia\/part-host(\/.*)?$/,
            /^@migaia\/part-runtime(\/.*)?$/,
            /^@migaia\/part-plugin-react(\/.*)?$/
          ]
        }
      }
    })
    /** Combined emitted ES bundle code across all output chunks. */
    const outputs = Array.isArray(bundleResult) ? bundleResult : [bundleResult]
    const bundledCode = outputs
      .flatMap((out) => ('output' in out ? out.output : []))
      .map((item) => ('code' in item ? item.code : ''))
      .join('\n')

    expect(bundledCode).toContain('echarts')
    expect(bundledCode).toContain('data-chart-engine')
    expect(bundledCode).not.toContain('vega-embed')
    expect(bundledCode).not.toContain('vega-lite')
    expect(bundledCode).not.toContain('VegaChart')
    expect(bundledCode).not.toContain('lightweight-charts')
    expect(bundledCode).not.toContain('recharts')
  })

  it('renders graphics shader@1 and scene@1 parts with uniform updates and shape hit-testing', async () => {
    /** Built graphics package entry URL. */
    const graphicsUrl = pathToFileURL(
      resolve(import.meta.dirname, '../../part-plugin-graphics/dist/index.js')
    ).href
    /** Loaded graphics components. */
    const graphicsMod = (await import(graphicsUrl)) as {
      readonly GraphicsShader: ComponentType<Record<string, unknown>>
      readonly GraphicsScene: ComponentType<Record<string, unknown>>
    }
    /** Isolated DOM harness with stubbed 2D canvas context. */
    const harness = createGraphicsDomHarness()
    activeHarnesses.push(harness)

    // Render `shader@1` and verify attributes, fallback draw, and reactive uniform update.
    act(() => {
      harness.root.render(
        createElement(graphicsMod.GraphicsShader, {
          speed: 2,
          mix: 0.75,
          width: 320,
          height: 180,
          animate: false,
          testId: 'shader-part'
        })
      )
    })
    /** Mounted `shader@1` host wrapper. */
    const shaderHost = harness.container.querySelector('[data-testid="shader-part"]') as HTMLElement
    expect(shaderHost.getAttribute('data-graphics-part')).toBe('shader@1')
    expect(shaderHost.getAttribute('data-uniform-speed')).toBe('2')
    expect(shaderHost.getAttribute('data-uniform-mix')).toBe('0.75')
    expect(shaderHost.getAttribute('data-shader-mode')).toBe('2d-fallback')
    expect(Number(shaderHost.getAttribute('data-shader-frame'))).toBeGreaterThanOrEqual(1)
    expect(harness.drawCalls).toContain('fillRect')

    // Render `scene@1` with declarative shapes and verify draw + click hit-testing.
    /** Selected shape ids captured via `onSelect`. */
    const selectedShapes: string[] = []
    /** Scene element created outside `act` to keep callback nesting at depth 1. */
    const sceneEl = createElement(graphicsMod.GraphicsScene, {
      width: 320,
      height: 200,
      animate: false,
      testId: 'scene-part',
      document: {
        background: '#0f172a',
        shapes: [
          { id: 'box-1', kind: 'rect', x: 10, y: 10, width: 40, height: 30, fill: '#38bdf8' },
          { id: 'orb-2', kind: 'circle', x: 120, y: 90, r: 24, fill: '#34d399' }
        ]
      },
      onSelect: (shapeId: string) => {
        selectedShapes.push(shapeId)
      }
    })
    act(() => {
      harness.root.render(sceneEl)
    })
    /** Mounted `scene@1` host wrapper and backing canvas. */
    const sceneHost = harness.container.querySelector('[data-testid="scene-part"]') as HTMLElement
    const canvas = sceneHost.querySelector('canvas') as HTMLCanvasElement
    expect(sceneHost.getAttribute('data-graphics-part')).toBe('scene@1')
    expect(Number(sceneHost.getAttribute('data-scene-frame'))).toBeGreaterThanOrEqual(1)
    expect(harness.drawCalls).toContain('arc')

    /** Stub canvas bounding box at origin so `(clientX, clientY)` maps 1:1 to scene coordinates. */
    canvas.getBoundingClientRect = fixedCanvasRect
    act(() => {
      canvas.dispatchEvent(
        new harness.window.MouseEvent('click', { clientX: 120, clientY: 90, bubbles: true })
      )
    })
    expect(selectedShapes).toEqual(['orb-2'])
  })
})
