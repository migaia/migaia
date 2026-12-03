/**
 * Page settings panel: route parameters come from the route, the metadata view leaves out the tree,
 * every page field has its own control (no save button), and each control change is one write
 * request.
 */
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  PAGE_SETTINGS_NONE,
  pageFieldChange,
  pageMetadataJson,
  routeCommit,
  routeParams,
  StudioPageSettingsPanel
} from '../src/runtime-entry.ts'

describe('route parameters', () => {
  it('lists the :name segments of a route in order', () => {
    expect(routeParams('/orders')).toEqual([])
    expect(routeParams('/orders/:orderId')).toEqual(['orderId'])
    expect(routeParams('/shop/:shopId/orders/:orderId?')).toEqual(['shopId', 'orderId'])
    expect(routeParams('')).toEqual([])
  })
})

describe('page metadata view', () => {
  it('prints the page without its tree and keeps text references', () => {
    const json = pageMetadataJson({
      id: 'orders',
      route: '/orders',
      title: { $t: 'orders.title' },
      root: { id: 'layout', part: 'shadcn:stack' }
    })
    expect(JSON.parse(json)).toEqual({
      id: 'orders',
      route: '/orders',
      title: { $t: 'orders.title' }
    })
  })
})

describe('page field change', () => {
  it('turns the none choice and an empty value into a delete', () => {
    expect(pageFieldChange('guard', PAGE_SETTINGS_NONE)).toEqual({
      op: 'field',
      field: 'guard',
      value: null
    })
    expect(pageFieldChange('route', '  /orders/:id ')).toEqual({
      op: 'field',
      field: 'route',
      value: '/orders/:id'
    })
    expect(pageFieldChange('onMount', '')).toEqual({ op: 'field', field: 'onMount', value: null })
  })
})

describe('StudioPageSettingsPanel', () => {
  it('renders one control per page field and no save button', () => {
    const html = renderToStaticMarkup(
      <StudioPageSettingsPanel
        locale="zh"
        page={{
          id: 'orders',
          route: '/orders/:orderId',
          onMount: 'load-orders',
          root: { id: 'layout', part: 'shadcn:stack', stores: ['cart'] }
        }}
        titleValues={{ zh: '订单', en: 'Orders' }}
        descriptionValues={{ zh: '', en: '' }}
        effectOptions={[{ value: 'load-orders', label: '加载订单列表' }]}
        layoutOptions={[]}
        storeOptions={[{ value: 'cart', label: '购物车' }]}
      />
    )
    for (const id of [
      'page-settings',
      'page-route',
      'page-route-params',
      'page-title-zh',
      'page-title-en',
      'page-description-zh',
      'page-description-en',
      'page-guard',
      'page-leave-guard',
      'page-onmount',
      'page-layout',
      'page-store-add',
      'page-stores',
      'code-page-metadata'
    ])
      expect(html, id).toContain(`data-testid="${id}"`)
    expect(html).toContain('data-param="orderId"')
    expect(html).toContain('加载订单列表')
    expect(html).toContain('购物车')
    expect(html).not.toContain('保存页面设置')
    expect(html).not.toContain('&quot;root&quot;')
  })
})

describe('route commit', () => {
  it('writes a changed route and never clears it', () => {
    expect(routeCommit(' /orders/:id ', '/orders')).toEqual({
      op: 'field',
      field: 'route',
      value: '/orders/:id'
    })
    expect(routeCommit('/orders', '/orders')).toBeUndefined()
    expect(routeCommit('   ', '/orders')).toBeUndefined()
  })
})

describe('StudioPageSettingsPanel without a page', () => {
  it('disables every control when no page is open', () => {
    const html = renderToStaticMarkup(<StudioPageSettingsPanel locale="en" />)
    expect(html).toMatch(
      /data-testid="page-route"[^>]*disabled=""|disabled=""[^>]*data-testid="page-route"/
    )
    expect(html).toMatch(
      /data-testid="page-title-zh"[^>]*disabled=""|disabled=""[^>]*data-testid="page-title-zh"/
    )
  })
})
