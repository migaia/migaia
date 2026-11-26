/** Acceptance tests for `http-api` endpoint tables and ordered HTTP interceptors. */
import { afterEach, describe, expect, it } from 'vitest'
import {
  addHttpInterceptor,
  clearHttpInterceptors,
  defineHttpApi,
  getHttpFeature,
  setHttpFeature,
  type IHttpFeature,
  type IHttpRequestOptions,
  type IHttpResponse
} from '@migaia/part-runtime'

/** Recorded request captured by the test `http` Feature spy. */
type ICapturedRequest = {
  readonly url: string
  readonly options: IHttpRequestOptions
}

/** Creates a spy `IHttpFeature` that records requests and returns a synthetic JSON response. */
function createSpyHttpFeature(captured: ICapturedRequest[]): IHttpFeature {
  return {
    name: 'spy',
    supportsProgress: false,
    async request<T = unknown>(
      url: string,
      options?: IHttpRequestOptions
    ): Promise<IHttpResponse<T>> {
      captured.push({ url, options: options ?? {} })
      return {
        status: 200,
        statusText: 'OK',
        ok: true,
        data: { ok: true, url } as T
      }
    }
  }
}

describe('http-api endpoint table and interceptors', () => {
  const defaultHttp = getHttpFeature()

  afterEach(() => {
    clearHttpInterceptors()
    setHttpFeature(defaultHttp)
  })

  it('routes endpoint calls through order-sorted interceptors into the active http Feature', async () => {
    /** Requests observed by the installed `http` Feature. */
    const captured: ICapturedRequest[] = []
    setHttpFeature(createSpyHttpFeature(captured))

    /** Execution trace proving ascending `order` regardless of registration order. */
    const trace: string[] = []

    /** Higher-order interceptor registered first; must execute second. */
    const offSecond = addHttpInterceptor({
      stage: 'request',
      order: 20,
      run(req) {
        trace.push('second')
        const prev = req.options.headers?.['X-Trace'] ?? ''
        return {
          url: req.url,
          options: {
            ...req.options,
            headers: {
              ...req.options.headers,
              'X-Tenant': 'acme',
              'X-Trace': prev ? `${prev},second` : 'second'
            }
          }
        }
      }
    })

    /** Lower-order interceptor registered second; must execute first. */
    const offFirst = addHttpInterceptor({
      stage: 'request',
      order: 10,
      run(req) {
        trace.push('first')
        return {
          url: req.url,
          options: {
            ...req.options,
            headers: {
              ...req.options.headers,
              'X-Auth': 'Bearer tok',
              'X-Trace': 'first'
            }
          }
        }
      }
    })

    /** Response interceptor that annotates response data. */
    const offResp = addHttpInterceptor({
      stage: 'response',
      order: 5,
      run(res) {
        trace.push('response')
        return {
          ...res,
          data: { ...(res.data as Record<string, unknown>), intercepted: true } as typeof res.data
        }
      }
    })

    /** Typed endpoint table built with `defineHttpApi`. */
    const api = defineHttpApi(
      {
        getProduct: { method: 'GET', path: '/products/:id' },
        updateProduct: { method: 'PATCH', path: '/products/:id' }
      },
      { baseUrl: 'https://api.example.test', headers: { 'X-Client': 'web' } }
    )

    const getRes = await api.getProduct<{ ok: boolean; url: string; intercepted?: boolean }>({
      params: { id: 'p-1' },
      query: { expand: 'sku' }
    })
    expect(getRes.ok).toBe(true)
    expect(getRes.data.intercepted).toBe(true)
    expect(trace).toEqual(['first', 'second', 'response'])
    expect(captured).toHaveLength(1)
    expect(captured[0].url).toBe('https://api.example.test/products/p-1?expand=sku')
    expect(captured[0].options.method).toBe('GET')
    expect(captured[0].options.headers).toEqual({
      'X-Client': 'web',
      'X-Auth': 'Bearer tok',
      'X-Tenant': 'acme',
      'X-Trace': 'first,second'
    })

    // Removing the first interceptor leaves only the second active.
    offFirst()
    trace.length = 0
    await api.updateProduct({ params: { id: 'p-1' }, body: { price: 99 } })
    expect(trace).toEqual(['second', 'response'])
    expect(captured).toHaveLength(2)
    expect(captured[1].options.method).toBe('PATCH')
    expect(captured[1].options.headers?.['X-Auth']).toBeUndefined()
    expect(captured[1].options.headers?.['X-Tenant']).toBe('acme')
    expect(captured[1].options.headers?.['X-Trace']).toBe('second')
    expect(captured[1].options.headers?.['Content-Type']).toBe('application/json')
    expect(captured[1].options.body).toBe(JSON.stringify({ price: 99 }))

    offSecond()
    offResp()
  })
})
