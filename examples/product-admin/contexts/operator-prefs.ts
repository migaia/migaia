import { defineContext } from '@migaia/part-host'

/**
 * Default store-backed per-field operator preferences context (`currency` and `locale` isolate
 * renders, D11).
 */
export default defineContext({
  fields: {
    currency: { store: 'admin-ui', select: 'currency' },
    locale: { store: 'admin-ui', select: 'locale' }
  }
})
