// @vitest-environment jsdom
import { act, type ComponentType } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ReactRouterApp } from '../../part-plugin-router-react-router/src/runtime.tsx'
import { TanstackRouterApp } from '../../part-plugin-router-tanstack/src/runtime.tsx'
import { RouterLink } from '../src/parts/link/index.tsx'
import {
  clearPrefetchedRoutes,
  fillRouteParams,
  getPrefetchedRoutes,
  useRouteParam,
  type IRouteRecord,
  type IRouterAppProps
} from '../src/runtime.ts'

/** Enables React 19 `act(...)` flushing inside jsdom. */
;(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true

/** Active DOM mount point cleaned up after each test. */
let container: HTMLDivElement
/** Active React root unmounted after each test. */
let root: Root

beforeEach(() => {
  clearPrefetchedRoutes()
  window.scrollTo = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    root.unmount()
  })
  container.remove()
  clearPrefetchedRoutes()
})

/** Sample product rows rendered as parameterized `<RouterLink>` items. */
const PRODUCTS = [
  { id: 'sku-101', title: 'Mechanical Keyboard' },
  { id: 'sku-202', title: 'Ergonomic Mouse' },
  { id: 'sku 303/pro', title: 'Studio Monitor' }
] as const

/**
 * Product list page rendering one `<RouterLink to="/products/:id" params={{ id }} prefetch="intent"
 * />` per row.
 */
function ProductListPage() {
  return (
    <ul data-testid="product-list">
      {PRODUCTS.map((item) => (
        <li key={item.id}>
          <RouterLink
            to="/products/:id"
            params={{ id: item.id }}
            prefetch="intent"
            testId={`product-link-${item.id}`}
            label={item.title}
          />
        </li>
      ))}
    </ul>
  )
}

/** Product detail page displaying the decoded `:id` route parameter. */
function ProductDetailPage() {
  /** Decoded `:id` param extracted from `/products/:id`. */
  const id = useRouteParam('id') ?? ''
  return <div data-testid="product-detail">{id}</div>
}

/** Runs the parameterized link + hover prefetch + click navigation scenario on `RouterApp`. */
async function runLinkParamsScenario(RouterApp: ComponentType<IRouterAppProps>): Promise<void> {
  clearPrefetchedRoutes()
  /** Preload spy attached to `/products/:id`. */
  const preloadDetail = vi.fn(async () => ({ default: ProductDetailPage }))
  /** Route table containing product list and parameterized detail route. */
  const routes: readonly IRouteRecord[] = [
    { id: 'products', path: '/products', component: ProductListPage },
    {
      id: 'product-detail',
      path: '/products/:id',
      component: ProductDetailPage,
      preload: preloadDetail
    }
  ]

  await act(async () => {
    root.render(<RouterApp routes={routes} mode="memory" initialPath="/products" />)
  })

  // Every row link fills `:id` with URI-encoded product id.
  /** First row anchor element. */
  const link1 = container.querySelector('[data-testid="product-link-sku-101"]') as HTMLAnchorElement
  /** Second row anchor element. */
  const link2 = container.querySelector('[data-testid="product-link-sku-202"]') as HTMLAnchorElement
  /** Third row anchor element with space and slash requiring URI encoding. */
  const link3 = container.querySelector(
    '[data-testid="product-link-sku 303/pro"]'
  ) as HTMLAnchorElement

  expect(link1.getAttribute('href')).toBe('/products/sku-101')
  expect(link2.getAttribute('href')).toBe('/products/sku-202')
  expect(link3.getAttribute('href')).toBe('/products/sku%20303%2Fpro')

  // Hovering (mouseover/pointerover) row 2 prefetches `/products/sku-202` and invokes the route preloader.
  await act(async () => {
    link2.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
    link2.dispatchEvent(new MouseEvent('pointerover', { bubbles: true }))
  })
  await vi.waitFor(() => {
    expect(getPrefetchedRoutes().has('/products/sku-202')).toBe(true)
    expect(preloadDetail).toHaveBeenCalledTimes(1)
  })
  expect(getPrefetchedRoutes().has('/products/sku-101')).toBe(false)

  // Clicking row 2 navigates to `/products/sku-202`.
  await act(async () => {
    link2.click()
  })
  await vi.waitFor(() => {
    expect(container.querySelector('[data-testid="product-detail"]')?.textContent).toBe('sku-202')
  })
}

describe('RouterLink parameterized paths and hover prefetch', () => {
  it('encodes :name segments deterministically via fillRouteParams', () => {
    expect(fillRouteParams('/products/:id', { id: 'p-1' })).toBe('/products/p-1')
    expect(fillRouteParams('/orgs/:org/products/:id', { org: 'acme', id: 'a b/c' })).toBe(
      '/orgs/acme/products/a%20b%2Fc'
    )
    expect(fillRouteParams('/static/path', { id: 'ignored' })).toBe('/static/path')
  })

  it('fills /products/<id> per row, prefetches on hover, and navigates on click under React Router', async () => {
    await runLinkParamsScenario(ReactRouterApp)
  })

  it('fills /products/<id> per row, prefetches on hover, and navigates on click under TanStack Router', async () => {
    await runLinkParamsScenario(TanstackRouterApp)
  })
})
