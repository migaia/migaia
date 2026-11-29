import { defineMessages } from '@migaia/part-host'

/**
 * Localized error message catalogs for the `errors` namespace (`errors:orderLocked`,
 * `errors:orderFatal`).
 */
export const errorMessages = {
  en: {
    orderLocked: 'Order is currently locked by another operator.',
    orderFatal: 'Fatal order processing error occurred.'
  },
  zh: {
    orderLocked: '订单已被其他操作员锁定。',
    orderFatal: '订单处理发生致命错误。'
  }
} as const

/** Message catalog unit registering the `errors` i18n namespace for D12 application errors. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'errorMessages'
})
