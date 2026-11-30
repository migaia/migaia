import { defineMessages } from '@migaia/part-host'

/** Localized UI copy for the Acme Orders application. */
export const commonMessages = {
  en: {
    'orders.title': 'Orders',
    'orders.subtitle': 'View, filter, and manage store orders in real time',
    'orders.filtersTitle': 'Filters',
    'orders.filtersDesc': 'Filter orders by fulfillment status or switch display currency.',
    'orders.statusLabel': 'Status',
    'orders.toggleCurrency': 'Toggle currency',
    'orders.reload': 'Reload',
    'orders.showPaid': 'Show paid',
    'orders.countSuffix': 'orders',
    'orders.liveTitle': 'Live Order Feed',
    'orders.liveDesc': 'Automatically refreshes whenever an order status is updated.',
    'orders.liveCaption': 'Synchronized with the latest fulfillment updates.'
  },
  zh: {
    'orders.title': '订单管理',
    'orders.subtitle': '实时查看、筛选并处理商店订单',
    'orders.filtersTitle': '筛选条件',
    'orders.filtersDesc': '按履约状态筛选订单或切换结算货币。',
    'orders.statusLabel': '订单状态',
    'orders.toggleCurrency': '切换币种',
    'orders.reload': '刷新订单',
    'orders.showPaid': '仅看已支付',
    'orders.countSuffix': '笔订单',
    'orders.liveTitle': '实时订单列表',
    'orders.liveDesc': '订单状态更新后自动刷新最新记录。',
    'orders.liveCaption': '与最新履约状态保持实时同步。'
  }
} as const

export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'commonMessages'
})
