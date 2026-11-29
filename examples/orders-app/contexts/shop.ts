import { defineContext } from '@migaia/part-host'

/** Shop-wide values a subtree can bind to. */
export default defineContext({ fields: { currency: { store: 'settings', select: 'currency' } } })
