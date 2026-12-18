/**
 * The Data tab writes HTTP operations of a resource through a request form: the resource, the
 * operation name, the method, the address, the parameters typed as `id, status`, and whether it is
 * a read. Picking an operation the editor wrote fills the form with its request, picking "new"
 * clears it, and saving sends `set-resource-request`. Hand-written operations are not offered.
 */
import { describe, expect, it } from 'vitest'
import { computeRequestFormView } from '../metadata/derives/request-form-view.ts'
import { REQUEST_NEW, requestFields, requestPayload } from '../metadata/helpers/resource-request.ts'
import type { IState } from '../metadata/types.ts'
import { readComposed } from '../../part-console/test/composed-metadata.ts'

/** Project with an orders resource holding one hand-written and one editor-written operation. */
const STATE = {
  units: [
    {
      kind: 'resource',
      id: 'orders',
      path: 'resources/orders.ts',
      config: {
        kind: 'resource',
        operations: { list: 'fetchOrders', setStatus: 'setStatusRequest' },
        reads: ['list'],
        requests: { setStatus: { method: 'PATCH', path: '/orders/:id', params: ['id', 'status'] } }
      }
    },
    {
      kind: 'resource',
      id: 'users',
      path: 'resources/users.ts',
      config: { kind: 'resource', operations: {} }
    }
  ],
  storeShapes: {}
} as unknown as IState

/** Empty request fields. */
const BLANK = {
  requestPick: REQUEST_NEW,
  requestResource: '',
  requestOp: '',
  requestMethod: '',
  requestPath: '',
  requestParams: '',
  requestRead: false,
  requestError: ''
}

describe('resource request form', () => {
  it('offers the resources and the operations the editor wrote', () => {
    /** View with nothing typed. */
    const view = computeRequestFormView({
      project: { state: STATE },
      ui: { locale: 'en', ...BLANK }
    })
    expect(view.resources.map((r) => r.value)).toEqual(['orders', 'users'])
    expect(view.picks.map((p) => p.value)).toEqual([REQUEST_NEW, 'orders.setStatus'])
    expect(view.resource).toBe('orders')
    expect(view.method).toBe('GET')
  })

  it('fills the form from a picked request and clears it for a new one', () => {
    expect(requestFields(STATE, 'orders.setStatus', '')).toEqual({
      requestPick: 'orders.setStatus',
      requestResource: 'orders',
      requestOp: 'setStatus',
      requestMethod: 'PATCH',
      requestPath: '/orders/:id',
      requestParams: 'id, status',
      requestRead: false,
      requestError: ''
    })
    expect(requestFields(STATE, REQUEST_NEW, 'users')).toEqual({
      ...BLANK,
      requestResource: 'users'
    })
  })

  it('sends the typed request with its parameters split', () => {
    expect(
      requestPayload({
        resource: 'orders',
        op: 'search',
        method: 'GET',
        path: '/orders',
        params: ' q, page ,',
        read: false
      })
    ).toEqual({
      resource: 'orders',
      op: 'search',
      method: 'GET',
      path: '/orders',
      params: ['q', 'page'],
      read: false
    })
  })

  it('is placed in the sources section and saves through its effect', () => {
    /** Editor page source. */
    const source = readComposed(new URL('../metadata/pages/editor.json', import.meta.url))
    expect(source).toContain('"id": "request-form"')
    expect(source).toContain('"effect": "save-resource-request"')
  })
})
