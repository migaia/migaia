/**
 * Devtools inspection data and drawer: how node bindings of every input shape are normalized, the
 * bounded chain ring and node table, store sampling with failing inspectors, the preview and jump
 * helpers, DOM-discovered nodes, the root wrapper options, the production no-op provider, and the
 * drawer's empty, error and action states.
 */
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import { act, createElement } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, describe, expect, it, vi } from 'vitest'
import devtoolsPlugin, {
  buildStudioJumpUrl,
  collectVisibleNodeBindings,
  DevtoolsController,
  devtoolsController,
  DevtoolsProvider,
  formatJsonPreview
} from '../src/index.ts'
import { DevtoolsProvider as NoopDevtoolsProvider } from '../src/noop.ts'

/** A mounted JSDOM window and its React root. */
type IHarness = {
  readonly window: Window & typeof globalThis
  readonly container: HTMLElement
  readonly root: Root
  readonly saved: Readonly<Record<string, unknown>>
}

/** Workspace require that loads JSDOM from a package that depends on it. */
const workspaceRequire = createRequire(
  resolve(import.meta.dirname, '../../storage-plugin-browser/package.json')
)

/** Global names swapped while a JSDOM window is mounted. */
const SWAPPED = ['window', 'document', 'HTMLElement', 'IS_REACT_ACT_ENVIRONMENT'] as const

/** Harnesses of the current test, closed after it. */
const harnesses: IHarness[] = []

afterEach(() => {
  for (const harness of harnesses.splice(0)) {
    act(() => harness.root.unmount())
    harness.window.close()
    Object.assign(globalThis, harness.saved)
  }
  vi.unstubAllEnvs()
})

/** Mounts a JSDOM window at `url` as the global DOM with a React root on `#root`. */
function mountDom(url = 'http://localhost/orders/'): IHarness {
  /** JSDOM module constructor. */
  const { JSDOM } = workspaceRequire('jsdom') as {
    readonly JSDOM: new (
      html: string,
      opts: { readonly url: string }
    ) => { readonly window: Window & typeof globalThis }
  }
  /** New window. */
  const dom = new JSDOM('<!doctype html><html><body><div id="root"></div></body></html>', { url })
  /** Writable view of the globals. */
  const g = globalThis as Record<string, unknown>
  /** Globals replaced by the window. */
  const saved: Record<string, unknown> = {}
  for (const name of SWAPPED) saved[name] = g[name]
  Object.assign(globalThis, {
    window: dom.window,
    document: dom.window.document,
    HTMLElement: dom.window.HTMLElement,
    IS_REACT_ACT_ENVIRONMENT: true
  })
  /** Mount container. */
  const container = dom.window.document.getElementById('root') as HTMLElement
  /** Harness kept for cleanup. */
  const harness: IHarness = { window: dom.window, container, root: createRoot(container), saved }
  harnesses.push(harness)
  return harness
}

/** Clicks the element with `data-testid` `id` inside `harness`. */
function clickTestId(harness: IHarness, id: string): void {
  /** Target button. */
  const el = harness.container.querySelector(`[data-testid="${id}"]`) as HTMLElement | null
  expect(el, id).not.toBeNull()
  act(() => {
    el?.click()
  })
}

/** Minimal project stub with optional devtools plugin options. */
function projectWith(devtools?: unknown): never {
  return {
    info: { org: 'acme', project: 'demo' },
    config: devtools === undefined ? {} : { pluginOptions: { devtools } }
  } as never
}

describe('DevtoolsController', () => {
  it('normalizes every binding shape of a raw binding map', () => {
    /** Controller under test. */
    const controller = new DevtoolsController({ now: () => 42 })
    controller.registerNodeBindings('n1', {
      a: { store: 'cart' },
      b: { derive: 'total' },
      c: { resource: 'orders' },
      d: { context: 'theme', field: 'mode' },
      e: { context: 'theme' },
      f: { hook: 'useUser', field: 'name' },
      g: { hook: 'useClock' },
      h: 'literal',
      i: { unknown: 1 },
      j: null,
      k: 7
    })
    /** Normalized record. */
    const record = controller.get().nodes[0]
    expect(record).toEqual({
      nodeId: 'n1',
      part: 'unknown',
      page: 'index',
      stores: ['cart'],
      derives: ['total'],
      bindings: [
        { prop: 'a', kind: 'store', target: 'cart' },
        { prop: 'b', kind: 'derive', target: 'total' },
        { prop: 'c', kind: 'resource', target: 'orders' },
        { prop: 'd', kind: 'context', target: 'theme.mode' },
        { prop: 'e', kind: 'context', target: 'theme.' },
        { prop: 'f', kind: 'hook', target: 'useUser.name' },
        { prop: 'g', kind: 'hook', target: 'useClock.' },
        { prop: 'h', kind: 'other', target: 'literal' },
        { prop: 'i', kind: 'other', target: 'i' },
        { prop: 'j', kind: 'other', target: 'j' },
        { prop: 'k', kind: 'other', target: 'k' }
      ],
      updatedAt: 42
    })
  })

  it('accepts descriptor arrays and structured records, keeping only string store and derive names', () => {
    /** Controller under test. */
    const controller = new DevtoolsController({ now: () => 1 })
    controller.registerNodeBindings('arr', [
      { prop: 'x', kind: 'store', target: 'cart.items' },
      { prop: 'y', kind: 'derive', target: 'sum' },
      { prop: 'z', kind: 'hook', target: 'h.f' }
    ])
    controller.registerNodeBindings('structured', {
      part: '',
      page: '',
      project: '',
      sourcePath: '',
      stores: ['s1', 3, 's1'],
      derives: [null, 'd1'],
      bindings: [{ prop: 'p', kind: 'store', target: 's2' }]
    })
    controller.registerNodeBindings('no-bindings', { part: 'ui:card', bindings: null })
    controller.registerNodeBindings('only-stores', { stores: 'nope', derives: 'nope' })
    /** Records by node id. */
    const nodes = Object.fromEntries(controller.get().nodes.map((node) => [node.nodeId, node]))
    expect(nodes.arr?.stores).toEqual(['cart.items'])
    expect(nodes.arr?.derives).toEqual(['sum'])
    expect(nodes.structured).toEqual({
      nodeId: 'structured',
      part: 'unknown',
      page: 'index',
      stores: ['s1', 's2'],
      derives: ['d1'],
      bindings: [{ prop: 'p', kind: 'store', target: 's2' }],
      updatedAt: 1
    })
    expect(nodes['no-bindings']).toMatchObject({ part: 'ui:card', bindings: [] })
    expect(nodes['only-stores']).toMatchObject({ stores: [], derives: [], bindings: [] })
  })

  it('evicts the oldest node at capacity, updates in place and unregisters once', () => {
    /** Controller holding two nodes. */
    const controller = new DevtoolsController({ maxNodes: 2 })
    /** Unregisters node `a`. */
    const unregisterA = controller.registerNodeBindings('a', [])
    controller.registerNodeBindings('b', [])
    controller.registerNodeBindings('b', { part: 'ui:b' })
    expect(controller.get().nodes.map((node) => node.nodeId)).toEqual(['a', 'b'])
    controller.registerNodeBindings('c', [])
    expect(controller.get().nodes.map((node) => node.nodeId)).toEqual(['b', 'c'])
    /** Snapshot version before the no-op unregister. */
    const version = controller.get().version
    unregisterA()
    expect(controller.get().version).toBe(version)
    /** Unregisters node `d`. */
    const unregisterD = controller.registerNodeBindings('d', [])
    unregisterD()
    expect(controller.get().nodes.map((node) => node.nodeId)).toEqual(['c'])
  })

  it('keeps the newest chain events in a bounded ring and clears it', () => {
    /** Controller keeping two chain events. */
    const controller = new DevtoolsController({ maxChainEvents: 2, now: () => 100 })
    /** First recorded entry. */
    const first = controller.recordChainEvent({
      nodeId: 'n',
      event: 'press',
      steps: 3,
      durationMs: 1,
      ok: false,
      error: 'boom'
    })
    expect(first).toEqual({
      id: 'chain-1',
      nodeId: 'n',
      event: 'press',
      steps: [],
      stepCount: 3,
      durationMs: 1,
      ok: false,
      error: 'boom',
      timestamp: 100
    })
    controller.recordChainEvent({
      nodeId: 'n',
      event: 'b',
      steps: ['s'],
      durationMs: 1,
      ok: true,
      page: 'p',
      timestamp: 5
    })
    controller.recordChainEvent({ nodeId: 'n', event: 'c', steps: [], durationMs: 1, ok: true })
    expect(controller.get().chains.map((entry) => entry.event)).toEqual(['c', 'b'])
    expect(controller.get().chains[1]).toMatchObject({ page: 'p', timestamp: 5 })
    controller.clearChains()
    expect(controller.get().chains).toEqual([])
    /** Version after the first clear. */
    const version = controller.get().version
    controller.clearChains()
    expect(controller.get().version).toBe(version)
  })

  it('samples store inspectors, reporting thrown values as errors, and notifies subscribers', () => {
    /** Controller under test. */
    const controller = new DevtoolsController()
    /** Value returned by the counting inspector. */
    let count = 0
    /** Notifications received. */
    let notified = 0
    /** Removes the subscription. */
    const unsubscribe = controller.subscribe(() => {
      notified += 1
    })
    controller.registerStoreInspector('count', () => count)
    controller.registerStoreInspector('error', () => {
      throw new Error('broken getter')
    })
    /** Unregisters the inspector that throws a non-Error. */
    const unregisterOdd = controller.registerStoreInspector('odd', () => {
      throw 'plain failure'
    })
    expect(controller.get().stores).toEqual([
      { id: 'count', state: 0 },
      { id: 'error', state: undefined, error: 'broken getter' },
      { id: 'odd', state: undefined, error: 'plain failure' }
    ])
    count = 5
    controller.refreshStores()
    expect(controller.get().stores[0]).toEqual({ id: 'count', state: 5 })
    unregisterOdd()
    unregisterOdd()
    expect(controller.get().stores.map((store) => store.id)).toEqual(['count', 'error'])
    expect(notified).toBe(5)
    unsubscribe()
    controller.refreshStores()
    expect(notified).toBe(5)
  })

  it('publishes the shared controller on window.__partomDevtools when loaded in a browser', async () => {
    /** Mounted window. */
    const harness = mountDom()
    vi.resetModules()
    /** Freshly evaluated runtime module. */
    const runtime = await import('../src/runtime.ts')
    expect((harness.window as unknown as Record<string, unknown>).__partomDevtools).toBe(
      runtime.devtoolsController
    )
  })
})

describe('devtools helpers', () => {
  it('builds jump URLs with default project and page segments', () => {
    expect(buildStudioJumpUrl('/', '//', 'a b')).toBe('/studio/default/index#a%20b')
    expect(buildStudioJumpUrl('/acme/app/', '/orders/', 'n')).toBe('/studio/acme/app/orders#n')
  })

  it('formats previews for undefined, long, circular and throwing values', () => {
    expect(formatJsonPreview(undefined)).toBe('undefined')
    expect(formatJsonPreview({ a: 1 })).toBe('{\n  "a": 1\n}')
    /** Preview of a value longer than the limit. */
    const long = formatJsonPreview('x'.repeat(900))
    expect(long.endsWith('\n...')).toBe(true)
    expect(long).toHaveLength(804)
    /** Self-referencing value. */
    const circular: Record<string, unknown> = {}
    circular.self = circular
    expect(formatJsonPreview(circular)).toContain('[unserializable: Converting circular')
    expect(
      formatJsonPreview({
        toJSON: () => {
          throw 'nope'
        }
      })
    ).toBe('[unserializable: nope]')
  })

  it('returns only registered nodes without a DOM', () => {
    /** Registered record. */
    const registered = new DevtoolsController({ now: () => 0 })
    registered.registerNodeBindings('r', [])
    expect(collectVisibleNodeBindings(registered.get().nodes, 'acme/x')).toEqual(
      registered.get().nodes
    )
  })

  it('adds DOM nodes once, with their live props, after the registered ones', () => {
    /** Mounted window at a nested page path. */
    const harness = mountDom('http://localhost/')
    /** Document of the window. */
    const doc = harness.window.document
    doc.body.innerHTML = [
      '<div data-node="r"></div>',
      '<div data-node="dom-1" data-part="ui:card"></div>',
      '<div data-node=""></div>',
      '<div data-node="dom-2"></div>',
      '<div data-node="dom-1"></div>'
    ].join('')
    ;(harness.window as unknown as Record<string, unknown>).__partProps = {
      'dom-1': { title: 'x', size: 2 }
    }
    /** Registered nodes. */
    const controller = new DevtoolsController({ now: () => 0 })
    controller.registerNodeBindings('r', [])
    /** Collected nodes. */
    const nodes = collectVisibleNodeBindings(controller.get().nodes, 'acme/x')
    expect(nodes.map((node) => node.nodeId)).toEqual(['r', 'dom-1', 'dom-2'])
    expect(nodes[1]).toEqual({
      nodeId: 'dom-1',
      part: 'ui:card',
      page: 'index',
      project: 'acme/x',
      sourcePath: 'pages/index.json',
      stores: [],
      derives: [],
      bindings: [
        { prop: 'title', kind: 'other', target: 'title' },
        { prop: 'size', kind: 'other', target: 'size' }
      ],
      updatedAt: 0
    })
    expect(nodes[2]).toMatchObject({ part: 'unknown', bindings: [] })
  })
})

describe('devtools plugin and providers', () => {
  it('omits the wrapper in production or when disabled, and passes defaultOpen through', () => {
    /** Wrappers when the dev flag is absent. */
    const plain = devtoolsPlugin.getAppRootWrappers?.(projectWith(), undefined) ?? []
    expect(plain[0]?.propsExpr).toBe('project={"acme/demo"}')
    /** Wrappers with `defaultOpen`. */
    const open =
      devtoolsPlugin.getAppRootWrappers?.(projectWith({ defaultOpen: true }), { dev: true }) ?? []
    expect(open[0]?.propsExpr).toBe('project={"acme/demo"} defaultOpen={true}')
    expect(
      devtoolsPlugin.getAppRootWrappers?.(projectWith({ enabled: false }), { dev: true })
    ).toEqual([])
    vi.stubEnv('NODE_ENV', 'production')
    expect(devtoolsPlugin.getAppRootWrappers?.(projectWith(), { dev: true })).toEqual([])
  })

  it('renders only the children in the production no-op provider', () => {
    expect(NoopDevtoolsProvider({ children: 'app' })).toBe('app')
    expect(NoopDevtoolsProvider({})).toBeNull()
  })

  it('shows empty states on every tab of the shared controller', () => {
    /** Mounted window. */
    const harness = mountDom()
    devtoolsController.clearChains()
    act(() => {
      harness.root.render(createElement(DevtoolsProvider, { defaultOpen: true }))
    })
    expect(harness.container.textContent).toContain('Close Devtools')
    expect(harness.container.textContent).toContain('No node bindings recorded.')
    clickTestId(harness, 'partom-devtools-tab-chains')
    expect(harness.container.textContent).toContain('No event-chain executions recorded.')
    clickTestId(harness, 'partom-devtools-tab-stores')
    expect(harness.container.textContent).toContain('No store inspectors registered.')
    clickTestId(harness, 'partom-devtools-toggle')
    expect(harness.container.querySelector('[data-testid="partom-devtools-panel"]')).toBeNull()
  })

  it('shows failed chains, store errors and DOM nodes, and clears and refreshes from the drawer', () => {
    /** Mounted window. */
    const harness = mountDom()
    harness.window.document.body.insertAdjacentHTML('beforeend', '<i data-node="dom-node"></i>')
    /** Controller shown by the drawer. */
    const controller = new DevtoolsController()
    controller.recordChainEvent({
      nodeId: 'n',
      event: 'press',
      steps: 0,
      durationMs: 2,
      ok: false,
      error: 'denied'
    })
    controller.registerStoreInspector('bad', () => {
      throw new Error('getter failed')
    })
    /** Value of the refreshed store. */
    let value = 1
    controller.registerStoreInspector('live', () => value)
    controller.registerNodeBindings('reg', [])
    act(() => {
      harness.root.render(createElement(DevtoolsProvider, { controller, defaultOpen: true }))
    })
    /** Card of the DOM node. */
    const card = harness.container.querySelector('[data-testid="partom-devtools-node-dom-node"]')
    expect(card?.textContent).toContain('part: unknown')
    expect(card?.textContent).toContain('source: pages/orders.json')
    expect(
      harness.container.querySelector('[data-testid="partom-devtools-node-reg"]')?.textContent
    ).not.toContain('source:')
    expect(card?.querySelector('a')?.getAttribute('href')).toBe(
      '/studio/acme/orders-app/orders#dom-node'
    )

    clickTestId(harness, 'partom-devtools-tab-chains')
    /** Chain card. */
    const chain = harness.container.querySelector('[data-testid="partom-devtools-chain-chain-1"]')
    expect(chain?.textContent).toContain('ERR · 2.0ms')
    expect(chain?.textContent).toContain('steps (0): none')
    expect(chain?.textContent).toContain('denied')
    clickTestId(harness, 'partom-devtools-clear-chains')
    expect(harness.container.textContent).toContain('No event-chain executions recorded.')

    clickTestId(harness, 'partom-devtools-tab-stores')
    expect(
      harness.container.querySelector('[data-testid="partom-devtools-store-bad"]')?.textContent
    ).toContain('getter failed')
    value = 2
    clickTestId(harness, 'partom-devtools-refresh-stores')
    expect(
      harness.container.querySelector('[data-testid="partom-devtools-store-live"] pre')?.textContent
    ).toBe('2')
  })
})
