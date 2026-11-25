import { defineMessages } from '@migaia/part-host'

/** Localized application error messages for the `errors` namespace (`en` and `zh`). */
export const errorMessages = {
  en: {
    orderLocked: 'Order is locked by fulfillment audit and cannot advance.',
    skuConflict: 'SKU conflict detected: duplicate SKU code or concurrent edit.'
  },
  zh: {
    orderLocked: '该订单已被履约审计锁定，无法推进状态。',
    skuConflict: '检测到 SKU 冲突：存在重复 SKU 编码或并发编辑。'
  }
} as const

/** Message catalog unit registering the `errors` i18n namespace for D12 application errors. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'errorMessages'
})
