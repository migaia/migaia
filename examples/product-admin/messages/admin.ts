import { defineMessages } from '@migaia/part-host'

/** Localized UI copy catalogs for the `admin` namespace (`en` and `zh`). */
export const adminMessages = {
  en: {
    brandTitle: 'Acme Commerce Back Office',
    sidebarTitle: 'Back Office',
    sidebarHide: 'Hide',
    toggleSidebar: 'Sidebar',
    toggleDrawer: 'Drawer',
    focusNextRegion: 'Next region (F6)',
    navDashboard: 'Dashboard',
    navProducts: 'Products',
    navCategories: 'Categories',
    navProductDetail: 'Flagship SKUs',
    navPromotions: 'Promotions',
    navOrders: 'Orders',
    onlineLabel: 'Online',
    offlineLabel: 'Offline',
    currencyLabel: 'Currency',
    localeLabel: 'Locale',
    themeLabel: 'Theme',
    exportCsv: 'Export CSV',
    newProductRhf: 'New Product (RHF + Zod)',
    newProductBuiltin: 'New Product (Built-in + Valibot)',
    bulkApply: 'Apply Bulk Price',
    saveProduct: 'Save Product & SKUs',
    loadMoreOrders: 'Load More Orders'
  },
  zh: {
    brandTitle: 'Acme 电商运营后台',
    sidebarTitle: '运营后台',
    sidebarHide: '收起',
    toggleSidebar: '侧栏',
    toggleDrawer: '抽屉',
    focusNextRegion: '切换区域 (F6)',
    navDashboard: '运营总览',
    navProducts: '商品目录',
    navCategories: '类目与规格',
    navProductDetail: '旗舰商品 SKU',
    navPromotions: '促销活动',
    navOrders: '履约订单',
    onlineLabel: '在线',
    offlineLabel: '离线',
    currencyLabel: '币种',
    localeLabel: '语言',
    themeLabel: '主题',
    exportCsv: '导出 CSV',
    newProductRhf: '新建商品 (RHF + Zod)',
    newProductBuiltin: '新建商品 (内置 + Valibot)',
    bulkApply: '批量调价',
    saveProduct: '保存商品与 SKU',
    loadMoreOrders: '加载更多订单'
  }
} as const

/** Message catalog unit registering the `admin` i18n namespace. */
export default defineMessages({
  defaultLocale: 'en',
  catalogs: 'adminMessages'
})
