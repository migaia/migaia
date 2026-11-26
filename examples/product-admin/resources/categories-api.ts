import { httpRequest, type IResourceOpContext } from '@migaia/part-runtime'
import { defineResource } from '@migaia/part-host'
import type { IMockCarrier, IMockCategory } from '../dev-mock/vite-mock-types.ts'

/** Category list + nested tree payload returned by `GET /__api/admin/categories`. */
export type ICategoriesPayload = {
  readonly items: readonly IMockCategory[]
  readonly tree: readonly (IMockCategory & { readonly children: readonly unknown[] })[]
}

/** Carrier list payload returned by `GET /__api/admin/carriers`. */
export type ICarriersPayload = {
  readonly items: readonly IMockCarrier[]
}

/** Fetches all categories and hierarchical tree from `GET /__api/admin/categories`. */
export async function fetchCategories(opCtx?: IResourceOpContext): Promise<ICategoriesPayload> {
  const res = await httpRequest<ICategoriesPayload>('/__api/admin/categories', {
    method: 'GET',
    signal: opCtx?.signal
  })
  return res.data
}

/** Fetches shipping carriers from `GET /__api/admin/carriers`. */
export async function fetchCarriers(opCtx?: IResourceOpContext): Promise<ICarriersPayload> {
  const res = await httpRequest<ICarriersPayload>('/__api/admin/carriers', {
    method: 'GET',
    signal: opCtx?.signal
  })
  return res.data
}

/** Normalizes local `cat-*` ids to match mock server ids (`audio`, `electronics`, etc.). */
function normalizeMockCategoryId(id: string): string {
  return id.startsWith('cat-') ? id.slice(4) : id
}

/** Saves an existing or newly created category via `PUT`/`POST /__api/admin/categories`. */
export async function saveCategoryOp(
  args?: {
    readonly id?: string
    readonly name?: string
    readonly parentId?: string | null
    readonly attributes?: readonly string[]
    readonly variations?: readonly string[]
    readonly productIds?: readonly string[]
    readonly create?: boolean
  },
  opCtx?: IResourceOpContext
): Promise<{ readonly item: IMockCategory; readonly tree: readonly unknown[] }> {
  const rawId =
    typeof args?.id === 'string' && args.id.length > 0 ? normalizeMockCategoryId(args.id) : ''
  const parentId =
    typeof args?.parentId === 'string' && args.parentId.length > 0
      ? normalizeMockCategoryId(args.parentId)
      : null
  const body = {
    id: rawId || undefined,
    name: args?.name ?? 'Untitled Category',
    parentId,
    attributes: args?.attributes ?? [],
    variations: args?.variations ?? [],
    productIds: args?.productIds ?? []
  }
  const method = args?.create === true || rawId.length === 0 ? 'POST' : 'PUT'
  try {
    const res = await httpRequest<{
      readonly item: IMockCategory
      readonly tree: readonly unknown[]
    }>('/__api/admin/categories', {
      method,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: opCtx?.signal
    })
    return res.data
  } catch (error) {
    if (method === 'PUT') {
      const res = await httpRequest<{
        readonly item: IMockCategory
        readonly tree: readonly unknown[]
      }>('/__api/admin/categories', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
        signal: opCtx?.signal
      })
      return res.data
    }
    throw error
  }
}

/** Built-in resource managing `/__api/admin/categories` and `/__api/admin/carriers`. */
export default defineResource({
  operations: {
    list: 'fetchCategories',
    save: 'saveCategoryOp',
    carriers: 'fetchCarriers'
  },
  io: {
    list: { input: 'list-query', output: 'list-response' },
    save: { input: 'category-action-input', output: 'action-result' },
    carriers: { input: 'list-query', output: 'list-response' }
  },
  reads: ['list', 'carriers'],
  tags: {
    list: ['categories'],
    carriers: ['carriers']
  },
  invalidates: {
    save: ['list']
  },
  invalidatesTags: {
    save: ['categories']
  }
})
