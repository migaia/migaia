import { defineDerive } from '@migaia/part-host'
import { paginationState, type IPaginationState } from '@migaia/part-plugin-shadcn'

/** Filter fields read by `products-page-window`. */
type IProductsPageWindowInputs = {
  readonly 'products-filter': { readonly pageIndex: number; readonly pageSize: number }
}

/** Params of `products-page-window`: the list's row total, bound to the products resource. */
type IProductsPageWindowParams = { readonly total?: number }

/**
 * Page window of the products list: the filter's 1-based page and page size against the row total
 * the list resource reports. Before the total loads the window shows a single page.
 */
export function computeProductsPageWindow(
  inputs: IProductsPageWindowInputs,
  params: IProductsPageWindowParams
): IPaginationState {
  /** Filter slice holding the page and page size. */
  const filter = inputs['products-filter']
  return paginationState({ page: filter.pageIndex, pageSize: filter.pageSize, total: params.total })
}

/** Page items and step targets for the products pagination bar. */
export default defineDerive({
  title: { zh: '商品分页窗口', en: 'Products page window' },
  description: {
    zh: '根据当前页、每页条数和商品总数算出要显示的页码与前后页',
    en: 'Page items and previous/next targets from the current page, page size and product total.'
  },
  reads: ['products-filter.pageIndex', 'products-filter.pageSize'],
  compute: 'computeProductsPageWindow'
})
