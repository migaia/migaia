import { defineErrors } from '@migaia/part-host'

/** Application error code catalog for the Acme Orders app (D12 / core R14). */
export default defineErrors({
  source: 'acme.orders',
  codes: {
    ORDER_LOCKED: { message: 'errors:orderLocked', severity: 'warning', report: true },
    ORDER_FATAL: { message: 'errors:orderFatal', severity: 'error', report: true }
  }
})
