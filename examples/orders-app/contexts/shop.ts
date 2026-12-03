import { defineContext } from '@migaia/part-host'

/** Shop-wide values a subtree can bind to. */
export default defineContext({
  title: { zh: '商店上下文', en: 'Shop Context' },
  description: {
    zh: '向订单视图子树提供商店全局结算币种。',
    en: 'Provides shop-wide currency settings to order view subtrees.'
  },
  fields: { currency: { store: 'settings', select: 'currency' } }
})
