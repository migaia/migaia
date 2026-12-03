import { defineContext } from '@migaia/part-host'

/** Store-backed per-field context supplying shop display currency and locale. */
export default defineContext({
  title: { zh: '语言与币种上下文', en: 'Locale & Currency Context' },
  description: {
    zh: '向子树提供商店当前的结算币种与界面语言。',
    en: 'Provides the active shop display currency and locale to descendant nodes.'
  },
  fields: {
    currency: { store: 'settings', select: 'currency' },
    locale: { store: 'settings', select: 'locale' }
  }
})
