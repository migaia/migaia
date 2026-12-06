import { defineMessages } from '@migaia/part-host'

/** Localized copy of the dashboard page (`en` and `zh`). */
export const dashboardMessages = {
  en: {
    headerTitle: 'Commerce Operations Dashboard',
    headerDescription: 'Live sales figures shown in four kinds of chart.',
    dashCompactIndicatorLabel: 'Compact',
    btnDashboardRefreshLabel: 'Refresh data',
    cardChartEchartsTitle: 'Revenue and orders trend',
    cardChartEchartsDescription: '30-day GMV line and daily order volume bars.',
    echartsTitle: 'Revenue Trend',
    kpiTodayPrefix: 'Today:',
    orderFeedTitle: 'Order activity',
    orderFeedDescription: 'The last 50 order status changes, as they happen.',
    streamStatePrefix: 'Live:',
    opsNotesTitle: 'Ops notes',
    opsNotesDescription: 'Notes every operator sees at once; the last 30 are kept.',
    opsNotesPlaceholder: 'Write a note for the team',
    opsNotesSendLabel: 'Send',
    kpiVelocityPrefix: 'Velocity:',
    kpiCartsPrefix: 'Carts:',
    viewIdPrefix: 'View ID:',
    cardChartRechartsTitle: 'Revenue share by category',
    cardChartRechartsDescription: 'Revenue split across the active categories.',
    cardChartLightweightTitle: 'Flagship SKU price history',
    cardChartLightweightDescription: 'Daily open/high/low/close promotional price candles.',
    cardChartVegaTitle: 'Warehouse × week stock heatmap',
    cardChartVegaDescription: 'Fulfillment hub capacity utilization over the last 6 weeks.'
  },
  zh: {
    headerTitle: '电商运营总览',
    headerDescription: '实时经营数据，以四种图表呈现。',
    dashCompactIndicatorLabel: '紧凑模式',
    btnDashboardRefreshLabel: '刷新数据',
    cardChartEchartsTitle: '收入与订单趋势',
    cardChartEchartsDescription: '近 30 天成交额折线与每日订单量柱形。',
    echartsTitle: '收入趋势',
    kpiTodayPrefix: '今日：',
    orderFeedTitle: '订单动态',
    orderFeedDescription: '最近 50 条订单状态变化，实时推送。',
    streamStatePrefix: '实时：',
    opsNotesTitle: '运营留言',
    opsNotesDescription: '所有运营同时可见的留言，保留最近 30 条。',
    opsNotesPlaceholder: '给团队留一句话',
    opsNotesSendLabel: '发送',
    kpiVelocityPrefix: '动销：',
    kpiCartsPrefix: '购物车：',
    viewIdPrefix: '视图标识：',
    cardChartRechartsTitle: '类目收入占比',
    cardChartRechartsDescription: '各在售类目的收入构成。',
    cardChartLightweightTitle: '旗舰 SKU 价格走势',
    cardChartLightweightDescription: '每日促销价的开盘、最高、最低与收盘。',
    cardChartVegaTitle: '仓库 × 周 库存热力图',
    cardChartVegaDescription: '近 6 周各履约仓的容量使用率。'
  }
} as const

/** Message catalog unit registering the `dashboard` i18n namespace. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'dashboardMessages'
})
