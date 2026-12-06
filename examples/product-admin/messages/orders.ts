import { defineMessages } from '@migaia/part-host'

/** Localized copy of the orders page (`en` and `zh`). */
export const ordersMessages = {
  en: {
    toolbarCardTitle: 'Fulfillment orders',
    streamStatePrefix: 'Live:',
    toolbarCardDescription:
      'Filter active orders, refresh orders and the dashboard together, and recover locked orders.',
    statusFilterTriggerPlaceholder: 'Status',
    statusFilterAll: 'All Statuses',
    statusFilterPending: 'Pending',
    statusFilterPaid: 'Paid',
    statusFilterShipped: 'Shipped',
    statusFilterDelivered: 'Delivered',
    searchInputPlaceholder: 'Search order # or customer...',
    btnOrdersParallelSyncLabel: 'Refresh orders and dashboard',
    btnAdvanceLockedOrderLabel: 'Advance Locked Order',
    ohNumber: 'Order #',
    ohCustomer: 'Customer',
    ohWarehouse: 'Warehouse',
    ohStatus: 'Status',
    ohTotal: 'Total',
    ohItems: 'Items',
    orderLocked: 'Locked',
    orderAdvanceLabel: 'Advance',
    agentAdvanceDescribe: 'Moves this order to its next status',
    agentSearchDescribe: 'Filters the orders by order number or customer'
  },
  zh: {
    toolbarCardTitle: '履约订单',
    streamStatePrefix: '实时：',
    toolbarCardDescription: '筛选进行中的订单，同时刷新订单与总览，并处理被锁定的订单。',
    statusFilterTriggerPlaceholder: '状态',
    statusFilterAll: '全部状态',
    statusFilterPending: '待付款',
    statusFilterPaid: '已付款',
    statusFilterShipped: '已发货',
    statusFilterDelivered: '已送达',
    searchInputPlaceholder: '搜索订单号或客户…',
    btnOrdersParallelSyncLabel: '同时刷新订单与总览',
    btnAdvanceLockedOrderLabel: '推进被锁定订单',
    ohNumber: '订单号',
    ohCustomer: '客户',
    ohWarehouse: '仓库',
    ohStatus: '状态',
    ohTotal: '金额',
    ohItems: '件数',
    orderLocked: '已锁定',
    orderAdvanceLabel: '推进',
    agentAdvanceDescribe: '把这笔订单推进到下一个状态',
    agentSearchDescribe: '按订单号或客户筛选订单'
  }
} as const

/** Message catalog unit registering the `orders` i18n namespace. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'ordersMessages'
})
