/**
 * Acceptance tests for `@migaia/part-plugin-devtools`: verifies dev-mode inspection panel displays
 * node bindings by address, event-chain execution records, and store snapshots while production
 * generated code and bundles contain zero devtools code.
 */
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { act, createElement } from 'react'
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
import { DevtoolsController, DevtoolsProvider } from '../src/index.ts'

/** Minimal JSDOM environment harness for mounting `DevtoolsProvider`. */
type IDomHarness = {
  readonly container: HTMLDivElement
  readonly root: Root
  readonly cleanup: () => void
}

/** Workspace require scoped to load JSDOM without touching package manifests. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Temporary directories removed after each test. */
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

/** Loads the built `reactTarget` from `@migaia/part-plugin-react`. */
async function loadReactTarget(): Promise<IGenerateTarget> {
  /** Built React target module URL. */
  const url = pathToFileURL(
    resolve(import.meta.dirname, '../../part-plugin-react/dist/index.js')
  ).href
  /** Imported target module. */
  const mod = (await import(url)) as { readonly reactTarget: IGenerateTarget }
  return mod.reactTarget
}

/** Creates an isolated JSDOM harness for interactive devtools drawer rendering. */
function createDomHarness(): IDomHarness {
  /** JSDOM module constructor. */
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
    url: 'http://localhost/orders'
  })
  /** Previous globals restored on cleanup. */
  const prev = {
    window: globalThis.window,
    document: globalThis.document,
    HTMLElement: globalThis.HTMLElement,
    actEnv: (globalThis as Record<string, unknown>).IS_REACT_ACT_ENVIRONMENT
  }
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Root DOM container. */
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
        IS_REACT_ACT_ENVIRONMENT: prev.actEnv
      })
    }
  }
}

describe('dev-only devtools injection and inspection panel', () => {
  it('displays node bindings by address, event-chain records, and store snapshots in dev mode', () => {
    /** Isolated devtools telemetry controller for this test. */
    const controller = new DevtoolsController()
    controller.registerNodeBindings('orders/save-button', {
      part: 'shadcn:button',
      page: 'orders',
      project: 'acme/commerce',
      sourcePath: 'pages/orders.json',
      bindings: {
        disabled: { store: 'orders-view', select: 'saving' },
        label: { derive: 'order-summary', select: 'ctaLabel' }
      }
    })
    controller.recordChainEvent({
      nodeId: 'orders/save-button',
      event: 'press',
      steps: ['effect:save-order', 'invalidate:orders'],
      durationMs: 14.5,
      ok: true,
      page: 'orders'
    })
    controller.registerStoreInspector('orders-view', () => ({ status: 'paid', count: 3 }))

    /** Isolated DOM harness hosting `DevtoolsProvider`. */
    const harness = createDomHarness()
    activeHarnesses.push(harness)

    act(() => {
      harness.root.render(
        createElement(
          DevtoolsProvider,
          { project: 'acme/commerce', controller },
          createElement('div', { 'data-testid': 'app-content' }, 'Orders App')
        )
      )
    })
    expect(harness.container.querySelector('[data-testid="app-content"]')?.textContent).toBe(
      'Orders App'
    )
    expect(harness.container.querySelector('[data-testid="partom-devtools-panel"]')).toBeNull()

    /** Open the floating Devtools drawer. */
    const toggleBtn = harness.container.querySelector(
      '[data-testid="partom-devtools-toggle"]'
    ) as HTMLButtonElement
    act(() => {
      toggleBtn.click()
    })
    /** Open drawer panel element. */
    const panel = harness.container.querySelector(
      '[data-testid="partom-devtools-panel"]'
    ) as HTMLElement
    expect(panel).not.toBeNull()

    /** Bindings tab shows node address, part, stores, derives, and metadata jump link. */
    const nodeCard = panel.querySelector(
      '[data-testid="partom-devtools-node-orders/save-button"]'
    ) as HTMLElement
    expect(nodeCard).not.toBeNull()
    expect(nodeCard.textContent).toContain('orders/save-button')
    expect(nodeCard.textContent).toContain('shadcn:button')
    expect(nodeCard.textContent).toContain('orders-view.saving')
    expect(nodeCard.textContent).toContain('order-summary.ctaLabel')
    /** Jump-to-metadata link for the inspected node address. */
    const jumpLink = nodeCard.querySelector(
      '[data-testid="partom-devtools-jump-orders/save-button"]'
    ) as HTMLAnchorElement
    expect(jumpLink.getAttribute('href')).toBe('/studio/acme/commerce/orders#orders%2Fsave-button')

    /** Switch to Event Chains tab and confirm the recorded execution appears. */
    const chainsTab = panel.querySelector(
      '[data-testid="partom-devtools-tab-chains"]'
    ) as HTMLButtonElement
    act(() => {
      chainsTab.click()
    })
    expect(panel.textContent).toContain('orders/save-button · press')
    expect(panel.textContent).toContain('effect:save-order -> invalidate:orders')
    expect(panel.textContent).toContain('OK · 14.5ms')

    /** Switch to Stores tab and confirm live store snapshot renders. */
    const storesTab = panel.querySelector(
      '[data-testid="partom-devtools-tab-stores"]'
    ) as HTMLButtonElement
    act(() => {
      storesTab.click()
    })
    /** Store snapshot card for `orders-view`. */
    const storeCard = panel.querySelector(
      '[data-testid="partom-devtools-store-orders-view"]'
    ) as HTMLElement
    expect(storeCard.textContent).toContain('"status": "paid"')
    expect(storeCard.textContent).toContain('"count": 3')
  })

  it('injects DevtoolsProvider in dev builds and strips all devtools code from production bundles', async () => {
    /** Temporary project enabling both shadcn and devtools plugins. */
    const projectDir = mkdtempSync(join(tmpdir(), 'part-devtools-strip-'))
    tempDirs.push(projectDir)
    /** Workspace plugin paths for shadcn and devtools. */
    const shadcnPlugin = resolve(import.meta.dirname, '../../part-plugin-shadcn')
    const devtoolsPluginDir = resolve(import.meta.dirname, '..')

    writeFileSync(
      join(projectDir, 'part.project.json'),
      JSON.stringify({ org: 'acme', project: 'devtools-demo' })
    )
    writeFileSync(
      join(projectDir, 'part.config.ts'),
      `import { defineProjectConfig } from '@migaia/part-host'\nexport default defineProjectConfig({ plugins: ${JSON.stringify([shadcnPlugin, devtoolsPluginDir])} })\n`
    )
    mkdirSync(join(projectDir, 'pages'), { recursive: true })
    writeFileSync(
      join(projectDir, 'pages', 'home.json'),
      JSON.stringify(
        {
          id: 'home',
          route: '/',
          root: { id: 'home-btn', part: 'shadcn:button', props: { label: 'Hello' } }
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

    /** React codegen target. */
    const target = await loadReactTarget()

    // Dev build emits `DevtoolsProvider` wrapper in `app.tsx`.
    const devDir = join(projectDir, '.generated-dev')
    const devEmitted = target.emit(project, graph, { outDir: devDir, dev: true })
    const devAppCode = devEmitted.get(join(devDir, 'app.tsx')) ?? ''
    expect(devAppCode).toContain('@migaia/part-plugin-devtools')
    expect(devAppCode).toContain('DevtoolsProvider')

    // Production build omits all references to devtools across every emitted file.
    const prodDir = join(projectDir, '.generated-prod')
    const prodEmitted = target.emit(project, graph, { outDir: prodDir, dev: false })
    generate(project, graph, { outDir: prodDir, dev: false }, target)
    for (const [, content] of prodEmitted) {
      expect(content).not.toContain('@migaia/part-plugin-devtools')
      expect(content).not.toContain('DevtoolsProvider')
      expect(content).not.toContain('__partomDevtools')
    }

    /** Bundle the production entry via Vite to confirm zero devtools code enters the bundle. */
    const bundleResult = await viteBuild({
      root: projectDir,
      mode: 'production',
      logLevel: 'silent',
      resolve: {
        alias: {
          '@migaia/part-plugin-shadcn/parts/button': resolve(
            import.meta.dirname,
            '../../part-plugin-shadcn/dist/parts/button/index.js'
          ),
          '@migaia/part-plugin-devtools': resolve(import.meta.dirname, '../dist/index.js')
        }
      },
      build: {
        write: false,
        minify: false,
        lib: {
          entry: join(prodDir, 'app.tsx'),
          formats: ['es'],
          fileName: 'app'
        },
        rollupOptions: {
          external: [
            /^react(\/.*)?$/,
            /^react-dom(\/.*)?$/,
            'lucide-react',
            'clsx',
            'class-variance-authority',
            /^@radix-ui\//,
            /^@migaia\/part-host(\/.*)?$/,
            /^@migaia\/part-runtime(\/.*)?$/,
            /^@migaia\/part-plugin-react(\/.*)?$/
          ]
        }
      }
    })
    /** Concatenated production bundle text. */
    const outputs = Array.isArray(bundleResult) ? bundleResult : [bundleResult]
    const bundledCode = outputs
      .flatMap((out) => ('output' in out ? out.output : []))
      .map((item) => ('code' in item ? item.code : ''))
      .join('\n')

    expect(bundledCode).not.toContain('DevtoolsProvider')
    expect(bundledCode).not.toContain('DevtoolsController')
    expect(bundledCode).not.toContain('partom-devtools-panel')
    expect(bundledCode).not.toContain('__partomDevtools')
  })
})
