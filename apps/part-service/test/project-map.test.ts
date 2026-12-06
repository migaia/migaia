/**
 * Acceptance tests for the server-side read-only cached project relationship map (`GET
 * /t/:tenant/w/:workspace/p/:project/map` and `ProjectMapService`): proves `@migaia/part-host`
 * graph parity, version/build/environment pointer overlays, content-hash cache hit on repeated
 * reads, and automatic invalidation on tree push and draft save.
 */
import { afterEach, describe, expect, it } from 'vitest'
import { PartCatalogErrorCode } from '../src/error-code.ts'
import { ProjectMapService, type IProjectMapResponse } from '../src/project-map.ts'
import { CONSOLE } from './identity/harness.ts'
import { codeOf, fileChange, Org } from './org.ts'

/** Open catalog fixtures closed after each test. */
const open: Org[] = []

afterEach(async () => {
  for (const org of open.splice(0)) await org.close()
})

/** Opens an `Org` fixture and registers it for teardown. */
async function openOrg(): Promise<Org> {
  /** Fresh fixture with owner, workspaces `shop`/`ops`, and project `site`. */
  const org = await Org.open()
  open.push(org)
  return org
}

/** Encodes UTF-8 text into base64 for `PUT /tree` payloads. */
function b64(text: string): string {
  return Buffer.from(text, 'utf8').toString('base64')
}

/** Minimal valid project files pushed into a catalog project tree. */
const INITIAL_TREE_FILES = [
  {
    path: 'part.project.json',
    content: JSON.stringify({ org: 'acme', project: 'site' })
  },
  {
    path: 'parts/hero/index.tsx',
    content:
      "import { definePart } from '@migaia/part-host'\nexport default definePart({ component: 'Hero', props: { title: 'string' }, events: [] })\nexport function Hero() { return null }\n"
  },
  {
    path: 'stores/counter.ts',
    content:
      "import { defineStore } from '@migaia/part-host'\nexport default defineStore({ initial: 'initialCounter', fields: { count: 'number' } })\nexport const initialCounter = { count: 0 }\n"
  },
  {
    path: 'pages/home.json',
    content: JSON.stringify({
      id: 'home',
      route: '/',
      root: {
        id: 'hero-1',
        part: 'hero',
        bind: { title: { store: 'counter', select: 'count' } }
      }
    })
  }
] as const

describe('server-side read-only cached project relationship map', () => {
  it('returns @migaia/part-host graph nodes/edges with delivery overlays, caches by content hash, and invalidates on tree push', async () => {
    /** Tenant fixture with owner, read-only member, and outsider. */
    const org = await openOrg()
    /** Member holding only read access on project `site`. */
    const reader = await org.member('map-reader@x.io', [
      { scope: { workspace: 'shop', project: 'site' }, access: 'read' }
    ])
    /** Outsider in another personal tenant. */
    const outsider = await org.h.signup('map-outsider@x.io', 'Outsider')
    /** Base HTTP path for project `site`. */
    const base = `/t/${org.tenant}/w/shop/p/site`

    // Auth guards: unauthenticated -> 401, outsider -> 404.
    const unauth = await org.h.request('GET', `${base}/map`, undefined, { origin: null })
    expect(unauth.status).toBe(401)
    expect(codeOf(unauth)).toBe(PartCatalogErrorCode.authRequired)

    const hidden = await org.h.request('GET', `${base}/map`, undefined, {
      session: outsider.session
    })
    expect(hidden.status).toBe(404)
    expect(codeOf(hidden)).toBe(PartCatalogErrorCode.scopeNotFound)

    // Push initial tree (rev 1) with a part, store, and page reading the store.
    const push1 = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 0,
        changes: INITIAL_TREE_FILES.map((file) => ({
          path: file.path,
          bytesBase64: b64(file.content)
        }))
      },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(push1.status).toBe(200)

    // First read compiles via `@migaia/part-host` (cache miss) and returns consistent nodes/edges.
    const firstRes = await org.h.request('GET', `${base}/map`, undefined, {
      session: reader.session
    })
    expect(firstRes.status).toBe(200)
    const first = firstRes.body as IProjectMapResponse
    expect(first.cached).toBe(false)
    expect(first.problems).toEqual([])
    expect(first.overlay.rev).toBe(1)

    const nodeIds = new Set(first.nodes.map((n) => n.id))
    expect(nodeIds.has('version:rev-1')).toBe(false)
    expect(nodeIds.has('page:home')).toBe(true)
    expect(nodeIds.has('part:hero')).toBe(true)
    expect(nodeIds.has('store:counter')).toBe(true)
    // Every node carries deterministic 3D shell coordinates `{ x, y, z }`.
    for (const node of first.nodes) {
      expect(typeof node.x).toBe('number')
      expect(typeof node.y).toBe('number')
      expect(typeof node.z).toBe('number')
    }
    expect(
      first.edges.some(
        (e) => e.from === 'node:home/hero-1' && e.to === 'part:hero' && e.kind === 'instance-of'
      )
    ).toBe(true)
    expect(
      first.edges.some(
        (e) => e.from === 'node:home/hero-1' && e.to === 'store:counter' && e.kind === 'reads'
      )
    ).toBe(true)

    // Per-node inspector endpoint (`GET .../map/node?address=store:counter`) returns contract & relations.
    const nodeDetailRes = await org.h.request(
      'GET',
      `${base}/map/node?address=${encodeURIComponent('store:counter')}`,
      undefined,
      { session: reader.session }
    )
    expect(nodeDetailRes.status).toBe(200)
    const detail = nodeDetailRes.body as {
      readonly node: { readonly id: string; readonly kind: string }
      readonly contract: { readonly kind: string; readonly id: string } | null
      readonly incoming: readonly {
        readonly kind: string
        readonly items: readonly { readonly id: string }[]
      }[]
      readonly usedBy: readonly { readonly id: string }[]
    }
    expect(detail.node.id).toBe('store:counter')
    expect(detail.contract?.kind).toBe('store')
    expect(
      detail.incoming.some(
        (g) => g.kind === 'reads' && g.items.some((i) => i.id === 'node:home/hero-1')
      )
    ).toBe(true)
    expect(detail.usedBy.some((u) => u.id === 'node:home/hero-1')).toBe(true)

    // Second read on the unchanged tree hits the content-hash cache.
    const secondRes = await org.h.request('GET', `${base}/map`, undefined, {
      session: reader.session
    })
    expect(secondRes.status).toBe(200)
    const second = secondRes.body as IProjectMapResponse
    expect(second.cached).toBe(true)
    expect(second.treeHash).toBe(first.treeHash)
    expect(second.nodes).toEqual(first.nodes)

    // Queue a build and publish it to `dev` -> map overlay includes build & env:dev pointer while tree cache stays hot.
    const buildRes = await org.h.request(
      'POST',
      `${base}/builds`,
      { rev: 1 },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(buildRes.status).toBe(200)
    const buildId = (buildRes.body as { readonly build: { readonly id: string } }).build.id

    const publishRes = await org.h.request(
      'POST',
      `${base}/env/dev/publish`,
      { buildId },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(publishRes.status).toBe(200)

    const withOverlayRes = await org.h.request('GET', `${base}/map`, undefined, {
      session: reader.session
    })
    expect(withOverlayRes.status).toBe(200)
    const withOverlay = withOverlayRes.body as IProjectMapResponse
    expect(withOverlay.cached).toBe(true)
    expect(withOverlay.overlay.envs.dev?.buildId).toBe(buildId)
    expect(
      withOverlay.overlay.builds.some((b) => b.id === buildId && b.status === 'succeeded')
    ).toBe(true)

    // Push rev 2 adding a second page -> content hash changes, cache invalidates, new page appears.
    const push2 = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 1,
        changes: [
          {
            path: 'pages/about.json',
            bytesBase64: b64(
              JSON.stringify({
                id: 'about',
                route: '/about',
                root: { id: 'hero-2', part: 'hero', props: { title: 'About' } }
              })
            )
          }
        ]
      },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(push2.status).toBe(200)

    const afterPushRes = await org.h.request('GET', `${base}/map`, undefined, {
      session: reader.session
    })
    expect(afterPushRes.status).toBe(200)
    const afterPush = afterPushRes.body as IProjectMapResponse
    expect(afterPush.cached).toBe(false)
    expect(afterPush.treeHash).not.toBe(first.treeHash)
    expect(afterPush.overlay.rev).toBe(2)
    expect(afterPush.nodes.some((n) => n.id === 'page:about')).toBe(true)
  })

  it('invalidates ProjectMapService cache on server draft.save and counts exact host rebuilds', async () => {
    /** Tenant fixture and direct `ProjectMapService` instance for rebuild-count assertions. */
    const org = await openOrg()
    /** Dedicated map service tracking exact cache-miss compilation counts. */
    const maps = new ProjectMapService()
    /** Target project reference. */
    const ref = { tenant: org.tenant, workspace: 'shop', project: 'site' }

    const first = await maps.readMap(org.h.store.kv, ref)
    expect(first.cached).toBe(false)
    expect(maps.rebuildCount).toBe(1)

    const second = await maps.readMap(org.h.store.kv, ref)
    expect(second.cached).toBe(true)
    expect(maps.rebuildCount).toBe(1)

    // Save a draft via `draft.save` command -> invalidates cache and increments rebuildCount.
    await org.save(
      'site',
      INITIAL_TREE_FILES.map((file) => fileChange(file.path, file.content))
    )

    const third = await maps.readMap(org.h.store.kv, ref)
    expect(third.cached).toBe(false)
    expect(maps.rebuildCount).toBe(2)
    expect(third.nodes.some((n) => n.id === 'page:home')).toBe(true)
    expect(third.nodes.some((n) => n.id === 'store:counter')).toBe(true)

    const fourth = await maps.readMap(org.h.store.kv, ref)
    expect(fourth.cached).toBe(true)
    expect(maps.rebuildCount).toBe(2)
  })

  it('passes through declared localized material titles and descriptions without synthesizing English names', async () => {
    const org = await openOrg()
    const base = `/t/${org.tenant}/w/shop/p/site`
    const pushRes = await org.h.request(
      'PUT',
      `${base}/tree`,
      {
        base: 0,
        changes: [
          {
            path: 'part.project.json',
            bytesBase64: b64(JSON.stringify({ org: 'acme', project: 'site' }))
          },
          {
            path: 'stores/order-filters.ts',
            bytesBase64: b64(
              [
                "import { defineStore } from '@migaia/part-host'",
                "export default defineStore({ initial: 'initialFilters', title: { zh: '订单筛选', en: 'Order Filters' }, description: { zh: '筛选订单列表的状态条件', en: 'Filter state for orders' } })",
                "export const initialFilters = { status: 'all' }"
              ].join('\n')
            )
          },
          {
            path: 'stores/raw-state.ts',
            bytesBase64: b64(
              [
                "import { defineStore } from '@migaia/part-host'",
                "export default defineStore({ initial: 'initialRaw' })",
                'export const initialRaw = { count: 0 }'
              ].join('\n')
            )
          }
        ]
      },
      { session: org.owner.session, origin: CONSOLE }
    )
    expect(pushRes.status).toBe(200)

    const mapRes = await org.h.request('GET', `${base}/map`, undefined, {
      session: org.owner.session
    })
    expect(mapRes.status).toBe(200)
    const mapBody = mapRes.body as IProjectMapResponse
    const titledNode = mapBody.nodes.find((n) => n.id === 'store:order-filters')
    const untitledNode = mapBody.nodes.find((n) => n.id === 'store:raw-state')
    expect(titledNode?.title).toEqual({ zh: '订单筛选', en: 'Order Filters' })
    expect(titledNode?.description).toEqual({
      zh: '筛选订单列表的状态条件',
      en: 'Filter state for orders'
    })
    expect(untitledNode?.title).toBeUndefined()
    expect(untitledNode?.label).toBe('raw-state')

    const mcRes = await org.h.request('GET', `${base}/material-center`, undefined, {
      session: org.owner.session
    })
    expect(mcRes.status).toBe(200)
    const mcItems = (
      mcRes.body as {
        readonly items: readonly {
          readonly address: string
          readonly id: string
          readonly title?: unknown
          readonly description?: unknown
        }[]
      }
    ).items
    const mcTitled = mcItems.find((i) => i.address === 'store:order-filters')
    const mcUntitled = mcItems.find((i) => i.address === 'store:raw-state')
    expect(mcTitled?.title).toEqual({ zh: '订单筛选', en: 'Order Filters' })
    expect(mcTitled?.description).toEqual({
      zh: '筛选订单列表的状态条件',
      en: 'Filter state for orders'
    })
    expect(mcUntitled?.title).toBeUndefined()
    expect(mcUntitled?.id).toBe('raw-state')
  })
})
