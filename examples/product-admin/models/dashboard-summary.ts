/** Output contract model for `resource:dashboard-api` summary and refresh operations. */
import { defineModel } from '@migaia/part-host'

export default defineModel({
  fields: {
    echartsOption: { type: 'object' },
    rechartsData: { type: 'array' },
    candles: { type: 'array' },
    vegaSpec: { type: 'object' },
    revenueTodayLabel: { type: 'string' },
    ordersPerMinLabel: { type: 'string' },
    activeCartsLabel: { type: 'string' },
    tickBadge: { type: 'string' },
    refreshedAt: { type: 'number' }
  }
})
