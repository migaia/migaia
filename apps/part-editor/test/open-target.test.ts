/**
 * Opening the editor at one item: the launch answer keeps the address the console passed, and
 * loading the project shows that page, node, fragment or unit instead of the first page.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadStudio } from '../metadata/effects/load-studio.ts'
import { initial as DRAFT, type IDraftState } from '../metadata/stores/draft.ts'
import { initial as FRAGMENT, type IFragmentState } from '../metadata/stores/fragment.ts'
import { initial as UI, type IUiState } from '../metadata/stores/ui.ts'
import { EditorServer } from '../src/server.ts'
import { CatalogHeader } from '../src/text.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Cleanup callbacks of one test. */
const cleanups: (() => Promise<void> | void)[] = []

afterEach(async () => {
  vi.unstubAllGlobals()
  for (const cleanup of cleanups.splice(0)) await cleanup()
})

/** In-memory store with the `get`/`update` shape effects use. */
class FakeStore<T> {
  /** Current value. */
  #value: T
  /** Creates the store with `value`. */
  constructor(value: T) {
    this.#value = value
  }
  /** Current value. */
  get(): T {
    return this.#value
  }
  /** Replaces the value with `fn(value)`. */
  update(fn: (value: T) => T): void {
    this.#value = fn(this.#value)
  }
}

/** Project with two pages, one project fragment and one store. */
const STATE = {
  project: 'acme/shop',
  graph: { nodes: [{ kind: 'store', id: 'orders' }], edges: [] },
  pages: [
    { id: 'home', route: '/', root: { id: 'home-root', part: 'box', children: [] } },
    {
      id: 'orders',
      route: '/orders',
      root: { id: 'orders-root', part: 'box', children: [{ id: 'orders-table', part: 'table' }] }
    }
  ],
  fragments: [{ id: 'currency-switch', origin: 'project', definition: {} }],
  units: [{ kind: 'store', id: 'orders' }],
  storeShapes: {}
}

/** Loads the studio with `open` in the page address; returns what ended up open. */
async function loadWith(open: string) {
  vi.stubGlobal('fetch', undefined)
  /** Address of the editor page. */
  const location = {
    search: `?lang=zh&open=${encodeURIComponent(open)}`,
    href: 'http://editor.test/'
  }
  vi.stubGlobal('location', location)
  vi.stubGlobal('window', { location })
  const draft = new FakeStore<IDraftState>(DRAFT)
  const fragment = new FakeStore<IFragmentState>(FRAGMENT)
  const ui = new FakeStore<IUiState>(UI)
  await loadStudio({
    stores: { draft, fragment, ui, project: new FakeStore({ projectId: '' }) },
    resources: {
      'dev-server': {
        listProjects: async () => ({ defaultProject: 'acme/shop', projects: [] }),
        getState: async () => STATE,
        getNodeCode: async () => ({ code: '' })
      }
    }
  } as never)
  const { tab, unitConfigKind, unitConfigId, toast } = ui.get()
  return {
    page: draft.get().page?.id,
    selected: draft.get().selected,
    fragment: fragment.get().id,
    tab,
    unit: `${unitConfigKind}:${unitConfigId}`,
    toast: toast.message
  }
}

describe('opening the editor at one item', () => {
  it('opens the page and selects the node', async () => {
    expect([await loadWith('page:orders'), await loadWith('node:orders/orders-table')]).toEqual([
      expect.objectContaining({ page: 'orders', selected: 'orders-table', tab: 'inspect' }),
      expect.objectContaining({ page: 'orders', selected: 'orders-table', tab: 'inspect' })
    ])
  })

  it('opens the fragment editor or the unit config editor', async () => {
    expect([await loadWith('fragment:currency-switch'), await loadWith('store:orders')]).toEqual([
      expect.objectContaining({ page: 'home', fragment: 'currency-switch', tab: 'fragment' }),
      expect.objectContaining({ page: 'home', tab: 'data', unit: 'store:orders' })
    ])
  })

  it('shows the unit settings first in the data tab, so an opened unit needs no scrolling', () => {
    /** Data tab of the editor page: its first section id. */
    const first = /"id":\s*"data-panel"[\s\S]*?"children":\s*\[\s*\{\s*"id":\s*"([^"]+)"/.exec(
      readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    )?.[1]
    expect(first).toBe('unit-config-section')
  })

  it('opens the first page and says so when the item no longer exists', async () => {
    expect([
      await loadWith('page:gone'),
      await loadWith('node:orders/gone'),
      await loadWith('fragment:gone'),
      await loadWith('store:gone')
    ]).toEqual([
      expect.objectContaining({ page: 'home', toast: '没有找到要打开的内容，可能已被删除' }),
      expect.objectContaining({ page: 'orders', toast: '没有找到要打开的内容，可能已被删除' }),
      expect.objectContaining({ page: 'home', toast: '没有找到要打开的内容，可能已被删除' }),
      expect.objectContaining({ page: 'home', toast: '没有找到要打开的内容，可能已被删除' })
    ])
  })

  it('keeps a valid address through the launch and drops anything else', async () => {
    const catalog = Bun.serve({
      hostname: '127.0.0.1',
      port: 0,
      fetch: () =>
        Response.json(
          { output: { tenant: 'acme', workspace: 'main', project: 'shop' } },
          {
            headers: { [CatalogHeader.sessionSet]: 'sid-1', [CatalogHeader.sessionMaxAge]: '3600' }
          }
        )
    })
    cleanups.push(() => catalog.stop(true))
    const editor = new EditorServer({
      service: `http://127.0.0.1:${catalog.port}`,
      editorOrigin: 'http://127.0.0.1',
      appClient: 'test-secret'
    })
    const origin = new URL(await editor.start(0)).origin
    cleanups.push(() => editor.stop())
    const urls: unknown[] = []
    for (const open of ['node:orders/orders-table', 'https://evil.example.com', '']) {
      const res = await fetch(`${origin}/launch?lang=zh&open=${encodeURIComponent(open)}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', origin: 'http://127.0.0.1' },
        body: JSON.stringify({ ticket: 'tkt-1' })
      })
      urls.push(((await res.json()) as { readonly url?: string }).url)
    }
    expect(urls).toEqual([
      '/t/acme/w/main/p/shop/e?lang=zh&open=node%3Aorders%2Forders-table',
      '/t/acme/w/main/p/shop/e?lang=zh',
      '/t/acme/w/main/p/shop/e?lang=zh'
    ])
  })
})
