import { defineStore } from '@migaia/part-host'

/** Storefront fulfillment & browser-native display tools state. */
export type IFulfillmentState = {
  readonly adminAccess: boolean
  readonly lastExport: string
  readonly activeTheme: string
  readonly clipboardStatus: string
  readonly panelResetKey: number
}

/** Initial fulfillment state with admin route guard enabled. */
export const initialFulfillmentState: IFulfillmentState = {
  adminAccess: true,
  lastExport: '',
  activeTheme: 'dark',
  clipboardStatus: '',
  panelResetKey: 0
}

export default defineStore({
  title: { zh: '履约工作台状态', en: 'Fulfillment Workspace State' },
  description: {
    zh: '保存门店履约权限、显示主题、剪贴板状态与最近导出记录。',
    en: 'Stores fulfillment access guard, active display theme, clipboard status, and latest export summary.'
  },
  initial: 'initialFulfillmentState',
  scope: 'app'
})
