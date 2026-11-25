import { defineStore } from '@migaia/part-host'

/** Filter, pagination, CSV export progress, and dialog engine state for the Products catalog. */
export type IProductsFilterState = {
  readonly promotion: string
  readonly gift: string
  readonly minPrice: string
  readonly maxPrice: string
  readonly category: string
  readonly listingTime: string
  readonly promoTime: string
  readonly stock: string
  readonly banned: string
  readonly search: string
  readonly pageIndex: number
  readonly pageSize: number
  readonly exportProgress: number
  readonly exportStatus: string
  readonly dialogEngine: 'rhf' | 'builtin'
  readonly dialogOpen: boolean
}

/** Initial products filter state matching page 1 / 20 items per page. */
export const initialProductsFilter: IProductsFilterState = {
  promotion: 'all',
  gift: 'all',
  minPrice: '',
  maxPrice: '',
  category: 'all',
  listingTime: 'all',
  promoTime: 'all',
  stock: 'all',
  banned: 'all',
  search: '',
  pageIndex: 1,
  pageSize: 20,
  exportProgress: 0,
  exportStatus: 'idle',
  dialogEngine: 'rhf',
  dialogOpen: false
}

/** Built-in store owning product catalog filter controls, pagination cursors, and CSV export status. */
export default defineStore({
  initial: 'initialProductsFilter',
  scope: 'app'
})
