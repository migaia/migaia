import { defineStore } from '@migaia/part-host'

/** Shop-wide display settings. */
export default defineStore({
  title: { zh: '商店设置', en: 'Shop Settings' },
  description: {
    zh: '持久化保存结算货币、界面语言等商店显示偏好。',
    en: 'Persists shop display preferences including currency symbol and locale.'
  },
  initial: 'initial',
  persist: { storage: 'local', version: 1 }
})

/** Currency symbol and locale used across the shop orders interface. */
export const initial = { currency: '¥', locale: 'zh-CN', note: 'demo' }
