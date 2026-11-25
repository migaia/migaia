import { defineErrors } from '@migaia/part-host'

/** Application error code catalog for the Acme Commerce Back Office (D12 / Core R14). */
export default defineErrors({
  source: 'acme.admin',
  codes: {
    ORDER_LOCKED: { message: 'errors:orderLocked', severity: 'warning', report: true },
    SKU_CONFLICT: { message: 'errors:skuConflict', severity: 'error', report: true }
  }
})
