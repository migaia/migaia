import { defineStore } from '@migaia/part-host'

/** Initial order filter state. */
export const initialFilters = { status: 'all', search: '' }

export default defineStore({
  initial: 'initialFilters',
  fields: { status: 'string', search: 'string' }
})
