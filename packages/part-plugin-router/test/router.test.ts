import { describe, expect, it } from 'vitest'
import { emitRouterApp, matchRoutePattern, normalizePathname, RouterEngine } from '../src/index.ts'

describe('@migaia/part-plugin-router', () => {
  it('matches parameterized route paths and emits bare specifiers for both engines', () => {
    expect(normalizePathname('products/:id/')).toBe('/products/:id')
    expect(matchRoutePattern('/products/:id', '/products/42').params).toEqual({ id: '42' })

    /** Minimal project stub for router app codegen. */
    const project = {
      info: { org: 'acme', project: 'demo' },
      config: {},
      units: new Map(),
      pages: [
        { id: 'home', route: '/', path: 'pages/home.json', root: { id: 'r', part: 'box' } },
        {
          id: 'detail',
          route: '/items/:id',
          path: 'pages/detail.json',
          root: { id: 'd', part: 'box' }
        }
      ],
      fragments: new Map(),
      storeShapes: new Map(),
      pluginRegistry: {}
    } as never

    /** Emitted React Router app entry. */
    const rr = emitRouterApp(project, '/tmp/out/app.tsx', RouterEngine['react-router'])
    expect(rr).toContain("from '@migaia/part-plugin-router-react-router/runtime'")
    expect(rr).toContain("from '@migaia/part-plugin-router/runtime'")

    /** Emitted TanStack Router app entry. */
    const ts = emitRouterApp(project, '/tmp/out/app.tsx', RouterEngine.tanstack)
    expect(ts).toContain("from '@migaia/part-plugin-router-tanstack/runtime'")
  })
})
