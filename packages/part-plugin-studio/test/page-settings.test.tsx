/**
 * Page settings helpers: route parameters come from the route, the metadata view leaves out the
 * tree, and each control change is one write request.
 */
import { describe, expect, it } from 'vitest'
import {
  PAGE_SETTINGS_NONE,
  pageFieldChange,
  pageMetadataJson,
  routeCommit,
  routeParams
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
