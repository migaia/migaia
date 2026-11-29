import { defineContext } from '@migaia/part-host'

/** Default store-backed per-field context (`currency` and `locale` subscribe independently, D11). */
export default defineContext({
  fields: {
    currency: { store: 'ctx-demo', select: 'currency' },
    locale: { store: 'ctx-demo', select: 'locale' }
  }
})
