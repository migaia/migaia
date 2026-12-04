// GENERATED project types for acme/product-admin. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId =
  | 'bulk-tray'
  | 'categories-view'
  | 'orders-view'
  | 'admin-ui'
  | 'sku-editor'
  | 'promo-campaign'
  | 'products-filter'
  | 'dialog-state'
export type IProjectDeriveId =
  | 'category-form-values'
  | 'sku-linked-fields'
  | 'promo-metrics'
  | 'category-tree'
  | 'products-page-window'
  | 'sku-cartesian'
export type IProjectResourceId = 'categories-api' | 'orders-api' | 'products-api' | 'dashboard-api'
export type IProjectEffectId =
  | 'admin-actions'
  | 'product-save-action'
  | 'sku-actions'
  | 'product-actions'
  | 'category-actions'
  | 'order-actions'
export type IProjectPartId =
  | 'operator-locale-badge'
  | 'operator-currency-badge'
  | 'react-bits:aurora-background'
  | 'react-bits:spotlight-card'
  | 'sku-picker-control'
  | 'category-transfer-slot'
  | 'react-bits:shiny-text'
  | 'ui-lib:stock-pill'
  | 'ui-lib:price-tag'
  | 'shadcn:command-empty'
  | 'shadcn:calendar-heading'
  | 'shadcn:carousel-next'
  | 'shadcn:select-trigger'
  | 'shadcn:tianshu-event-chain'
  | 'shadcn:tabs'
  | 'shadcn:tianshu-form-field'
  | 'shadcn:kbd'
  | 'shadcn:section-badge'
  | 'shadcn:live-region'
  | 'shadcn:card-title'
  | 'shadcn:alert-dialog-description'
  | 'shadcn:breadcrumb-separator'
  | 'shadcn:pagination'
  | 'shadcn:tianshu-tenant-menu'
  | 'shadcn:calendar-previous'
  | 'shadcn:tianshu-list-page'
  | 'shadcn:tianshu-activity-timeline'
  | 'shadcn:collapsible-content'
  | 'shadcn:tooltip'
  | 'shadcn:tianshu-upgrade-diff'
  | 'shadcn:card-header'
  | 'shadcn:input-otp'
  | 'shadcn:tianshu-project-card'
  | 'shadcn:pagination-previous'
  | 'shadcn:dropdown-menu-separator'
  | 'shadcn:table-caption'
  | 'shadcn:hover-card-content'
  | 'shadcn:section'
  | 'shadcn:pagination-content'
  | 'shadcn:calendar'
  | 'shadcn:accordion-content'
  | 'shadcn:card'
  | 'shadcn:navigation-menu'
  | 'shadcn:calendar-weekday'
  | 'shadcn:tianshu-stat-strip'
  | 'shadcn:cell-input'
  | 'shadcn:empty'
  | 'shadcn:menubar'
  | 'shadcn:progress'
  | 'shadcn:alert-dialog-content'
  | 'shadcn:sheet-content'
  | 'shadcn:tianshu-settings-section'
  | 'shadcn:alert-dialog'
  | 'shadcn:dropdown-menu-trigger'
  | 'shadcn:tianshu-integration-card'
  | 'shadcn:tianshu-form-footer'
  | 'shadcn:tianshu-project-tabs'
  | 'shadcn:section-header'
  | 'shadcn:tianshu-search-trigger'
  | 'shadcn:input'
  | 'shadcn:pagination-next'
  | 'shadcn:calendar-next'
  | 'shadcn:alert'
  | 'shadcn:dropdown-menu-item'
  | 'shadcn:accordion'
  | 'shadcn:skeleton'
  | 'shadcn:select-content'
  | 'shadcn:separator'
  | 'shadcn:tianshu-danger-zone'
  | 'shadcn:input-otp-separator'
  | 'shadcn:toast'
  | 'shadcn:collapsible-trigger'
  | 'shadcn:dialog-header'
  | 'shadcn:tianshu-editor-layout'
  | 'shadcn:tianshu-header-bar'
  | 'shadcn:hover-card'
  | 'shadcn:tianshu-toast-stack'
  | 'shadcn:tianshu-rail-tree'
  | 'shadcn:carousel-dot'
  | 'shadcn:tianshu-message-matrix'
  | 'shadcn:checkbox'
  | 'shadcn:table-header'
  | 'shadcn:label'
  | 'shadcn:alert-dialog-title'
  | 'shadcn:tianshu-empty-state'
  | 'shadcn:dropdown-menu'
  | 'shadcn:accordion-trigger'
  | 'shadcn:slider'
  | 'shadcn:tianshu-material-detail'
  | 'shadcn:hover-card-trigger'
  | 'shadcn:command-input'
  | 'shadcn:alert-title'
  | 'shadcn:alert-dialog-close'
  | 'shadcn:spinner'
  | 'shadcn:carousel-content'
  | 'shadcn:radio-group-item'
  | 'shadcn:carousel-previous'
  | 'shadcn:dropdown-menu-content'
  | 'shadcn:carousel'
  | 'shadcn:tianshu-inspector-section'
  | 'shadcn:alert-dialog-trigger'
  | 'shadcn:alert-dialog-cancel'
  | 'shadcn:breadcrumb-item'
  | 'shadcn:tianshu-dialog'
  | 'shadcn:table-body'
  | 'shadcn:tianshu-data-table'
  | 'shadcn:toggle-group'
  | 'shadcn:context-menu'
  | 'shadcn:dialog-title'
  | 'shadcn:popover-content'
  | 'shadcn:toggle'
  | 'shadcn:dialog'
  | 'shadcn:tianshu-map-panel'
  | 'shadcn:popover'
  | 'shadcn:toast-close'
  | 'shadcn:cell-select-option'
  | 'shadcn:accordion-item'
  | 'shadcn:textarea'
  | 'shadcn:dialog-close'
  | 'shadcn:tianshu-auth-split'
  | 'shadcn:button'
  | 'shadcn:tabs-list'
  | 'shadcn:dialog-content'
  | 'shadcn:toast-title'
  | 'shadcn:scroll-area'
  | 'shadcn:table'
  | 'shadcn:tianshu-avatar-menu'
  | 'shadcn:collapsible'
  | 'shadcn:table-head'
  | 'shadcn:dialog-footer'
  | 'shadcn:calendar-grid'
  | 'shadcn:table-cell'
  | 'shadcn:avatar'
  | 'shadcn:command-list'
  | 'shadcn:aspect-ratio'
  | 'shadcn:carousel-item'
  | 'shadcn:switch'
  | 'shadcn:tabs-trigger'
  | 'shadcn:alert-description'
  | 'shadcn:tianshu-segmented-control'
  | 'shadcn:cell-number'
  | 'shadcn:dropdown-menu-shortcut'
  | 'shadcn:tianshu-editor-bar'
  | 'shadcn:tooltip-trigger'
  | 'shadcn:dialog-description'
  | 'shadcn:command-item'
  | 'shadcn:resizable'
  | 'shadcn:tianshu-token-swatches'
  | 'shadcn:navigation-menu-item'
  | 'shadcn:cell-date'
  | 'shadcn:field-error'
  | 'shadcn:command'
  | 'shadcn:radio-group'
  | 'shadcn:popover-trigger'
  | 'shadcn:section-title'
  | 'shadcn:text'
  | 'shadcn:toast-action'
  | 'shadcn:select'
  | 'shadcn:stack'
  | 'shadcn:breadcrumb-page'
  | 'shadcn:pagination-link'
  | 'shadcn:breadcrumb'
  | 'shadcn:resizable-panel'
  | 'shadcn:tianshu-preset-cards'
  | 'shadcn:toast-description'
  | 'shadcn:dialog-trigger'
  | 'shadcn:tianshu-page-head'
  | 'shadcn:input-otp-slot'
  | 'shadcn:drawer-content'
  | 'shadcn:select-item'
  | 'shadcn:tianshu-crumbs'
  | 'shadcn:resizable-handle'
  | 'shadcn:tianshu-graph-toolbar'
  | 'shadcn:alert-dialog-action'
  | 'shadcn:tianshu-table-skeleton'
  | 'shadcn:tianshu-delivery-pipeline'
  | 'shadcn:table-row'
  | 'shadcn:card-content'
  | 'shadcn:calendar-day'
  | 'shadcn:pagination-ellipsis'
  | 'shadcn:link-button'
  | 'shadcn:tianshu-alert'
  | 'shadcn:tianshu-graph-inspector'
  | 'shadcn:card-description'
  | 'shadcn:tooltip-content'
  | 'shadcn:cell-select'
  | 'shadcn:toggle-group-item'
  | 'shadcn:tabs-content'
  | 'shadcn:badge'
  | 'shadcn:tianshu-app-shell'
  | 'layout:scale-region'
  | 'layout:splitter'
  | 'layout:native-region'
  | 'layout:card-region'
  | 'layout:region'
  | 'layout:shell-grid'
  | 'layout:control'
  | 'layout:grid'
  | 'motion:stage'
  | 'graphics:transition'
  | 'graphics:dot-grid'
  | 'graphics:trail'
  | 'graphics:chart-glow'
  | 'graphics:backdrop-blur'
  | 'graphics:graph-map-3d'
  | 'graphics:focus-glow'
  | 'graphics:three-scene'
  | 'graphics:pulse'
  | 'graphics:graph-control'
  | 'graphics:ripple'
  | 'graphics:graph-map'
  | 'graphics:grain'
  | 'graphics:noise-field'
  | 'graphics:orbital-field'
  | 'graphics:gradient-field'
  | 'graphics:radial-map'
  | 'graphics:shader'
  | 'graphics:sheen'
  | 'graphics:pivot-glow'
  | 'graphics:vignette'
  | 'graphics:star-field'
  | 'graphics:scene'
  | 'graphics:shimmer'
  | 'chart-echarts:chart'
  | 'chart-vega:chart'
  | 'chart-lightweight:chart'
  | 'chart-recharts:chart'
  | 'router:outlet'
  | 'router:link'
export type IProjectContextId = 'compat-brand' | 'density-prefs' | 'operator-prefs'

export type IProjectModel_dashboard_summary = {
  readonly echartsOption?: Readonly<Record<string, unknown>>
  readonly rechartsData?: readonly unknown[]
  readonly candles?: readonly unknown[]
  readonly vegaSpec?: Readonly<Record<string, unknown>>
  readonly revenueTodayLabel?: string
  readonly ordersPerMinLabel?: string
  readonly activeCartsLabel?: string
  readonly tickBadge?: string
  readonly refreshedAt?: number
}
export type IProjectModel_new_product_zod = {
  readonly productType: string
  readonly name: string
  readonly sku: string
  readonly categoryId: string
  readonly price: number
  readonly shippingMethod?: string
  readonly weight?: number
  readonly carrierId?: string
  readonly licenseType?: string
  readonly downloadUrl?: string
  readonly seatCount?: number
  readonly expiryDate?: string
  readonly durationMinutes?: number
  readonly supportTier?: string
  readonly bundleSkus?: readonly unknown[]
}
export type IProjectModel_list_response = {
  readonly items?: readonly unknown[]
  readonly total?: number
  readonly pageIndex?: number
  readonly pageSize?: number
  readonly ok?: boolean
}
export type IProjectModel_admin_action_input = {
  readonly op?: string
  readonly value?: string
  readonly text?: string
  readonly url?: string
}
export type IProjectModel_product_action_input = {
  readonly op?: string
  readonly field?: string
  readonly value?: string
  readonly pageIndex?: number
  readonly pageSize?: number
  readonly engine?: string
  readonly id?: string
  readonly action?: string
  readonly payload?: Readonly<Record<string, unknown>>
}
export type IProjectModel_spu_edit_zod = {
  readonly name: string
  readonly sku: string
  readonly brand: string
  readonly categoryId: string
  readonly price: number
  readonly stock: number
  readonly status: string
}
export type IProjectModel_new_product_valibot = {
  readonly productType: string
  readonly name: string
  readonly sku: string
  readonly categoryId: string
  readonly price: number
  readonly shippingMethod?: string
  readonly weight?: number
  readonly carrierId?: string
  readonly licenseType?: string
  readonly downloadUrl?: string
  readonly seatCount?: number
  readonly expiryDate?: string
  readonly durationMinutes?: number
  readonly supportTier?: string
  readonly bundleSkus?: readonly unknown[]
}
export type IProjectModel_sku_action_input = {
  readonly op?: string
  readonly rowKey?: string
  readonly column?: string
  readonly value?: string
  readonly sku?: string
  readonly axis?: string
  readonly values?: Readonly<Record<string, unknown>>
  readonly fileName?: string
  readonly payloadBytes?: number
}
export type IProjectModel_order_action_input = {
  readonly op?: string
  readonly status?: string
  readonly search?: string
  readonly id?: string
  readonly step?: number
  readonly value?: string
}
export type IProjectModel_list_query = {
  readonly status?: string
  readonly search?: string
  readonly category?: string
  readonly stock?: string
  readonly pageIndex?: number
  readonly pageSize?: number
  readonly id?: string
}
export type IProjectModel_category_valibot = {
  readonly id: string
  readonly name: string
  readonly attributesText: string
  readonly variationsText: string
}
export type IProjectModel_product_save_input = {
  readonly skuConflict?: boolean
}
export type IProjectModel_category_action_input = {
  readonly op?: string
  readonly id?: string
  readonly name?: string
  readonly parentId?: string
  readonly fromId?: string
  readonly toId?: string
  readonly position?: string
  readonly productId?: string
  readonly attributes?: readonly unknown[]
  readonly variations?: readonly unknown[]
  readonly attributesText?: string
  readonly variationsText?: string
}
export type IProjectModel_action_result = {
  readonly ok: boolean
  readonly op?: string
  readonly id?: string
  readonly count?: number
  readonly status?: string
}

export type IProjectStoreState_bulk_tray = {
  readonly selected: Record<string, unknown>
  readonly count: number
  readonly lastBulkAction: string
}
export type IProjectStoreState_categories_view = {
  readonly nodes: readonly {
    readonly id: string
    readonly name: string
    readonly parentId: null
    readonly attributes: readonly string[]
    readonly variations: readonly string[]
    readonly productIds: readonly unknown[]
  }[]
  readonly selectedId: string
  readonly selectedName: string
  readonly attributes: readonly string[]
  readonly variations: readonly string[]
  readonly linkedProductIds: readonly string[]
  readonly availableProducts: readonly { readonly id: string; readonly name: string }[]
  readonly saveNote: string
  readonly draftName: string
}
export type IProjectStoreState_orders_view = {
  readonly status: string
  readonly visibleCount: number
  readonly caughtCode: string
  readonly lastAction: string
  readonly search: string
}
export type IProjectStoreState_admin_ui = {
  readonly currency: string
  readonly locale: string
  readonly theme: string
  readonly brandName: string
  readonly density: string
  readonly lastClipboard: string
  readonly storefrontUrl: string
  readonly newProductResult: string
}
export type IProjectStoreState_sku_editor = Record<string, unknown>
export type IProjectStoreState_promo_campaign = {
  readonly headline: string
  readonly shaderSpeed: number
  readonly motionPreset: string
  readonly reducedMotion: boolean
  readonly animRuns: number
}
export type IProjectStoreState_products_filter = {
  readonly promotion: string
  readonly gift: string
  readonly minPrice: string
  readonly maxPrice: string
  readonly category: string
  readonly listingTime: string
  readonly promoTime: string
  readonly stock: string
  readonly banned: string
  readonly search: string
  readonly pageIndex: number
  readonly pageSize: number
  readonly exportProgress: number
  readonly exportStatus: string
  readonly dialogEngine: string
  readonly dialogOpen: boolean
}
export type IProjectStoreState_dialog_state = {
  readonly open: boolean
  readonly engine: string
  readonly lastSubmitted: string
}

export type IProjectStoreStateMap = {
  readonly 'bulk-tray': IProjectStoreState_bulk_tray
  readonly 'categories-view': IProjectStoreState_categories_view
  readonly 'orders-view': IProjectStoreState_orders_view
  readonly 'admin-ui': IProjectStoreState_admin_ui
  readonly 'sku-editor': IProjectStoreState_sku_editor
  readonly 'promo-campaign': IProjectStoreState_promo_campaign
  readonly 'products-filter': IProjectStoreState_products_filter
  readonly 'dialog-state': IProjectStoreState_dialog_state
}

export type IProjectResourceMap = {
  readonly 'categories-api': {
    readonly list: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
    readonly save: (
      args?: IProjectModel_category_action_input
    ) => Promise<IProjectModel_action_result>
    readonly carriers: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
  }
  readonly 'orders-api': {
    readonly list: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
    readonly advance: (
      args?: IProjectModel_order_action_input
    ) => Promise<IProjectModel_action_result>
    readonly setQuery: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
  }
  readonly 'products-api': {
    readonly list: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
    readonly detail: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
    readonly create: (
      args?: IProjectModel_product_action_input
    ) => Promise<IProjectModel_action_result>
    readonly save: (
      args?: IProjectModel_product_action_input
    ) => Promise<IProjectModel_action_result>
    readonly setQuery: (args?: IProjectModel_list_query) => Promise<IProjectModel_list_response>
  }
  readonly 'dashboard-api': {
    readonly summary: (args?: IProjectModel_list_query) => Promise<IProjectModel_dashboard_summary>
    readonly refresh: (args?: IProjectModel_list_query) => Promise<IProjectModel_dashboard_summary>
  }
}

export type IProjectUnitExports = {
  readonly 'store:bulk-tray': 'initialBulkTray'
  readonly 'store:categories-view': 'initialCategoriesView'
  readonly 'store:orders-view': 'initialOrdersView' | 'ordersReducer'
  readonly 'store:admin-ui': 'initialAdminUi'
  readonly 'store:sku-editor': 'initialSkuEditor'
  readonly 'store:promo-campaign': 'initialPromoCampaign' | 'promoReducer'
  readonly 'store:products-filter': 'initialProductsFilter'
  readonly 'store:dialog-state': 'initialDialogState'
  readonly 'derive:category-form-values': 'computeCategoryFormValues'
  readonly 'derive:sku-linked-fields': 'computeSkuLinkedFields'
  readonly 'derive:promo-metrics': 'computePromoMetrics'
  readonly 'derive:category-tree': 'buildCategoryTree'
  readonly 'derive:products-page-window': 'computeProductsPageWindow'
  readonly 'derive:sku-cartesian': 'computeSkuCartesian'
  readonly 'resource:categories-api': 'fetchCategories' | 'fetchCarriers' | 'saveCategoryOp'
  readonly 'resource:orders-api': 'fetchOrdersList' | 'syncOrdersQuery' | 'advanceOrderOp'
  readonly 'resource:products-api':
    | 'buildProductsQueryString'
    | 'fetchProductsList'
    | 'fetchProductDetail'
    | 'syncProductsQuery'
    | 'createProductOp'
    | 'saveProductOp'
  readonly 'resource:dashboard-api': 'fetchDashboardSummary' | 'refreshDashboardOp'
  readonly 'effect:admin-actions': 'runAdminAction'
  readonly 'effect:product-save-action': 'runProductSaveAction'
  readonly 'effect:sku-actions': 'runSkuAction'
  readonly 'effect:product-actions': 'runProductAction'
  readonly 'effect:category-actions': 'runCategoryAction'
  readonly 'effect:order-actions': 'runOrderAction'
  readonly 'errors:admin-errors': never
  readonly 'context:compat-brand': never
  readonly 'context:density-prefs': never
  readonly 'context:operator-prefs': never
  readonly 'model:dashboard-summary': never
  readonly 'model:new-product-zod': 'newProductZodSchema' | 'NEW_PRODUCT_BRANCH_FIELDS'
  readonly 'model:list-response': never
  readonly 'model:admin-action-input': never
  readonly 'model:product-action-input': never
  readonly 'model:spu-edit-zod': 'spuEditZodSchema' | 'formatSpuPrice' | 'parseSpuPrice'
  readonly 'model:new-product-valibot': 'newProductValibotSchema'
  readonly 'model:sku-action-input': never
  readonly 'model:order-action-input': never
  readonly 'model:list-query': never
  readonly 'model:category-valibot': 'categoryValibotSchema'
  readonly 'model:product-save-input': never
  readonly 'model:category-action-input': never
  readonly 'model:action-result': never
  readonly 'messages:errors': 'errorMessages'
  readonly 'messages:admin': 'adminMessages'
  readonly 'theme:tianshu': never
  readonly 'part:operator-locale-badge': 'OperatorLocaleBadge'
  readonly 'part:operator-currency-badge': 'OperatorCurrencyBadge'
  readonly 'part:react-bits:aurora-background': 'AuroraBackground'
  readonly 'part:react-bits:spotlight-card': 'SpotlightCard'
  readonly 'part:sku-picker-control': 'SkuPickerControl'
  readonly 'part:category-transfer-slot': 'CategoryTransferSlot'
  readonly 'part:react-bits:shiny-text': 'ShinyText'
  readonly 'part:ui-lib:stock-pill': 'StockPill'
  readonly 'part:ui-lib:price-tag': 'PriceTag'
  readonly 'part:shadcn:command-empty': 'ShadcnCommandEmpty'
  readonly 'part:shadcn:calendar-heading': 'ShadcnCalendarHeading'
  readonly 'part:shadcn:carousel-next': 'ShadcnCarouselNext'
  readonly 'part:shadcn:select-trigger': 'ShadcnSelectTrigger'
  readonly 'part:shadcn:tianshu-event-chain': 'TianshuEventChainPart'
  readonly 'part:shadcn:tabs': 'ShadcnTabs'
  readonly 'part:shadcn:tianshu-form-field': 'TianshuFormFieldPart'
  readonly 'part:shadcn:kbd': 'ShadcnKbd'
  readonly 'part:shadcn:section-badge': 'ShadcnSectionBadge'
  readonly 'part:shadcn:live-region': 'ShadcnLiveRegion'
  readonly 'part:shadcn:card-title': 'ShadcnCardTitle'
  readonly 'part:shadcn:alert-dialog-description': 'ShadcnAlertDialogDescription'
  readonly 'part:shadcn:breadcrumb-separator': 'ShadcnBreadcrumbSeparator'
  readonly 'part:shadcn:pagination': 'ShadcnPagination'
  readonly 'part:shadcn:tianshu-tenant-menu': 'TianshuTenantMenuPart'
  readonly 'part:shadcn:calendar-previous': 'ShadcnCalendarPrevious'
  readonly 'part:shadcn:tianshu-list-page': 'TianshuListPagePart'
  readonly 'part:shadcn:tianshu-activity-timeline': 'TianshuActivityTimelinePart'
  readonly 'part:shadcn:collapsible-content': 'ShadcnCollapsibleContent'
  readonly 'part:shadcn:tooltip': 'ShadcnTooltip'
  readonly 'part:shadcn:tianshu-upgrade-diff': 'TianshuUpgradeDiffPart'
  readonly 'part:shadcn:card-header': 'ShadcnCardHeader'
  readonly 'part:shadcn:input-otp': 'ShadcnInputOtp'
  readonly 'part:shadcn:tianshu-project-card': 'TianshuProjectCardPart'
  readonly 'part:shadcn:pagination-previous': 'ShadcnPaginationPrevious'
  readonly 'part:shadcn:dropdown-menu-separator': 'ShadcnDropdownMenuSeparator'
  readonly 'part:shadcn:table-caption': 'ShadcnTableCaption'
  readonly 'part:shadcn:hover-card-content': 'ShadcnHoverCardContent'
  readonly 'part:shadcn:section': 'ShadcnSection'
  readonly 'part:shadcn:pagination-content': 'ShadcnPaginationContent'
  readonly 'part:shadcn:calendar': 'ShadcnCalendar'
  readonly 'part:shadcn:accordion-content': 'ShadcnAccordionContent'
  readonly 'part:shadcn:card': 'ShadcnCard'
  readonly 'part:shadcn:navigation-menu': 'ShadcnNavigationMenu'
  readonly 'part:shadcn:calendar-weekday': 'ShadcnCalendarWeekday'
  readonly 'part:shadcn:tianshu-stat-strip': 'TianshuStatStripPart'
  readonly 'part:shadcn:cell-input': 'ShadcnCellInput'
  readonly 'part:shadcn:empty': 'ShadcnEmpty'
  readonly 'part:shadcn:menubar': 'ShadcnMenubar'
  readonly 'part:shadcn:progress': 'ShadcnProgress'
  readonly 'part:shadcn:alert-dialog-content': 'ShadcnAlertDialogContent'
  readonly 'part:shadcn:sheet-content': 'ShadcnSheetContent'
  readonly 'part:shadcn:tianshu-settings-section': 'TianshuSettingsSectionPart'
  readonly 'part:shadcn:alert-dialog': 'ShadcnAlertDialog'
  readonly 'part:shadcn:dropdown-menu-trigger': 'ShadcnDropdownMenuTrigger'
  readonly 'part:shadcn:tianshu-integration-card': 'TianshuIntegrationCardPart'
  readonly 'part:shadcn:tianshu-form-footer': 'TianshuFormFooterPart'
  readonly 'part:shadcn:tianshu-project-tabs': 'TianshuProjectTabsPart'
  readonly 'part:shadcn:section-header': 'ShadcnSectionHeader'
  readonly 'part:shadcn:tianshu-search-trigger': 'TianshuSearchTriggerPart'
  readonly 'part:shadcn:input': 'ShadcnInput'
  readonly 'part:shadcn:pagination-next': 'ShadcnPaginationNext'
  readonly 'part:shadcn:calendar-next': 'ShadcnCalendarNext'
  readonly 'part:shadcn:alert': 'ShadcnAlert'
  readonly 'part:shadcn:dropdown-menu-item': 'ShadcnDropdownMenuItem'
  readonly 'part:shadcn:accordion': 'ShadcnAccordion'
  readonly 'part:shadcn:skeleton': 'ShadcnSkeleton'
  readonly 'part:shadcn:select-content': 'ShadcnSelectContent'
  readonly 'part:shadcn:separator': 'ShadcnSeparator'
  readonly 'part:shadcn:tianshu-danger-zone': 'TianshuDangerZonePart'
  readonly 'part:shadcn:input-otp-separator': 'ShadcnInputOtpSeparator'
  readonly 'part:shadcn:toast': 'ShadcnToast'
  readonly 'part:shadcn:collapsible-trigger': 'ShadcnCollapsibleTrigger'
  readonly 'part:shadcn:dialog-header': 'ShadcnDialogHeader'
  readonly 'part:shadcn:tianshu-editor-layout': 'TianshuEditorLayoutPart'
  readonly 'part:shadcn:tianshu-header-bar': 'TianshuHeaderBarPart'
  readonly 'part:shadcn:hover-card': 'ShadcnHoverCard'
  readonly 'part:shadcn:tianshu-toast-stack': 'TianshuToastStackPart'
  readonly 'part:shadcn:tianshu-rail-tree': 'TianshuRailTreePart'
  readonly 'part:shadcn:carousel-dot': 'ShadcnCarouselDot'
  readonly 'part:shadcn:tianshu-message-matrix': 'TianshuMessageMatrixPart'
  readonly 'part:shadcn:checkbox': 'ShadcnCheckbox'
  readonly 'part:shadcn:table-header': 'ShadcnTableHeader'
  readonly 'part:shadcn:label': 'ShadcnLabel'
  readonly 'part:shadcn:alert-dialog-title': 'ShadcnAlertDialogTitle'
  readonly 'part:shadcn:tianshu-empty-state': 'TianshuEmptyStatePart'
  readonly 'part:shadcn:dropdown-menu': 'ShadcnDropdownMenu'
  readonly 'part:shadcn:accordion-trigger': 'ShadcnAccordionTrigger'
  readonly 'part:shadcn:slider': 'ShadcnSlider'
  readonly 'part:shadcn:tianshu-material-detail': 'TianshuMaterialDetailPart'
  readonly 'part:shadcn:hover-card-trigger': 'ShadcnHoverCardTrigger'
  readonly 'part:shadcn:command-input': 'ShadcnCommandInput'
  readonly 'part:shadcn:alert-title': 'ShadcnAlertTitle'
  readonly 'part:shadcn:alert-dialog-close': 'ShadcnAlertDialogClose'
  readonly 'part:shadcn:spinner': 'ShadcnSpinner'
  readonly 'part:shadcn:carousel-content': 'ShadcnCarouselContent'
  readonly 'part:shadcn:radio-group-item': 'ShadcnRadioGroupItem'
  readonly 'part:shadcn:carousel-previous': 'ShadcnCarouselPrevious'
  readonly 'part:shadcn:dropdown-menu-content': 'ShadcnDropdownMenuContent'
  readonly 'part:shadcn:carousel': 'ShadcnCarousel'
  readonly 'part:shadcn:tianshu-inspector-section': 'TianshuInspectorSectionPart'
  readonly 'part:shadcn:alert-dialog-trigger': 'ShadcnAlertDialogTrigger'
  readonly 'part:shadcn:alert-dialog-cancel': 'ShadcnAlertDialogCancel'
  readonly 'part:shadcn:breadcrumb-item': 'ShadcnBreadcrumbItem'
  readonly 'part:shadcn:tianshu-dialog': 'TianshuDialogPart'
  readonly 'part:shadcn:table-body': 'ShadcnTableBody'
  readonly 'part:shadcn:tianshu-data-table': 'TianshuDataTablePart'
  readonly 'part:shadcn:toggle-group': 'ShadcnToggleGroup'
  readonly 'part:shadcn:context-menu': 'ShadcnContextMenu'
  readonly 'part:shadcn:dialog-title': 'ShadcnDialogTitle'
  readonly 'part:shadcn:popover-content': 'ShadcnPopoverContent'
  readonly 'part:shadcn:toggle': 'ShadcnToggle'
  readonly 'part:shadcn:dialog': 'ShadcnDialog'
  readonly 'part:shadcn:tianshu-map-panel': 'TianshuMapPanelPart'
  readonly 'part:shadcn:popover': 'ShadcnPopover'
  readonly 'part:shadcn:toast-close': 'ShadcnToastClose'
  readonly 'part:shadcn:cell-select-option': 'ShadcnCellSelectOption'
  readonly 'part:shadcn:accordion-item': 'ShadcnAccordionItem'
  readonly 'part:shadcn:textarea': 'ShadcnTextarea'
  readonly 'part:shadcn:dialog-close': 'ShadcnDialogClose'
  readonly 'part:shadcn:tianshu-auth-split': 'TianshuAuthSplitPart'
  readonly 'part:shadcn:button': 'ShadcnButton'
  readonly 'part:shadcn:tabs-list': 'ShadcnTabsList'
  readonly 'part:shadcn:dialog-content': 'ShadcnDialogContent'
  readonly 'part:shadcn:toast-title': 'ShadcnToastTitle'
  readonly 'part:shadcn:scroll-area': 'ShadcnScrollArea'
  readonly 'part:shadcn:table': 'ShadcnTable'
  readonly 'part:shadcn:tianshu-avatar-menu': 'TianshuAvatarMenuPart'
  readonly 'part:shadcn:collapsible': 'ShadcnCollapsible'
  readonly 'part:shadcn:table-head': 'ShadcnTableHead'
  readonly 'part:shadcn:dialog-footer': 'ShadcnDialogFooter'
  readonly 'part:shadcn:calendar-grid': 'ShadcnCalendarGrid'
  readonly 'part:shadcn:table-cell': 'ShadcnTableCell'
  readonly 'part:shadcn:avatar': 'ShadcnAvatar'
  readonly 'part:shadcn:command-list': 'ShadcnCommandList'
  readonly 'part:shadcn:aspect-ratio': 'ShadcnAspectRatio'
  readonly 'part:shadcn:carousel-item': 'ShadcnCarouselItem'
  readonly 'part:shadcn:switch': 'ShadcnSwitch'
  readonly 'part:shadcn:tabs-trigger': 'ShadcnTabsTrigger'
  readonly 'part:shadcn:alert-description': 'ShadcnAlertDescription'
  readonly 'part:shadcn:tianshu-segmented-control': 'TianshuSegmentedControlPart'
  readonly 'part:shadcn:cell-number': 'ShadcnCellNumber'
  readonly 'part:shadcn:dropdown-menu-shortcut': 'ShadcnDropdownMenuShortcut'
  readonly 'part:shadcn:tianshu-editor-bar': 'TianshuEditorBarPart'
  readonly 'part:shadcn:tooltip-trigger': 'ShadcnTooltipTrigger'
  readonly 'part:shadcn:dialog-description': 'ShadcnDialogDescription'
  readonly 'part:shadcn:command-item': 'ShadcnCommandItem'
  readonly 'part:shadcn:resizable': 'ShadcnResizable'
  readonly 'part:shadcn:tianshu-token-swatches': 'TianshuTokenSwatchesPart'
  readonly 'part:shadcn:navigation-menu-item': 'ShadcnNavigationMenuItem'
  readonly 'part:shadcn:cell-date': 'ShadcnCellDate'
  readonly 'part:shadcn:field-error': 'ShadcnFieldError'
  readonly 'part:shadcn:command': 'ShadcnCommand'
  readonly 'part:shadcn:radio-group': 'ShadcnRadioGroup'
  readonly 'part:shadcn:popover-trigger': 'ShadcnPopoverTrigger'
  readonly 'part:shadcn:section-title': 'ShadcnSectionTitle'
  readonly 'part:shadcn:text': 'ShadcnText'
  readonly 'part:shadcn:toast-action': 'ShadcnToastAction'
  readonly 'part:shadcn:select': 'ShadcnSelect'
  readonly 'part:shadcn:stack': 'ShadcnStack'
  readonly 'part:shadcn:breadcrumb-page': 'ShadcnBreadcrumbPage'
  readonly 'part:shadcn:pagination-link': 'ShadcnPaginationLink'
  readonly 'part:shadcn:breadcrumb': 'ShadcnBreadcrumb'
  readonly 'part:shadcn:resizable-panel': 'ShadcnResizablePanel'
  readonly 'part:shadcn:tianshu-preset-cards': 'TianshuPresetCardsPart'
  readonly 'part:shadcn:toast-description': 'ShadcnToastDescription'
  readonly 'part:shadcn:dialog-trigger': 'ShadcnDialogTrigger'
  readonly 'part:shadcn:tianshu-page-head': 'TianshuPageHeadPart'
  readonly 'part:shadcn:input-otp-slot': 'ShadcnInputOtpSlot'
  readonly 'part:shadcn:drawer-content': 'ShadcnDrawerContent'
  readonly 'part:shadcn:select-item': 'ShadcnSelectItem'
  readonly 'part:shadcn:tianshu-crumbs': 'TianshuCrumbsPart'
  readonly 'part:shadcn:resizable-handle': 'ShadcnResizableHandle'
  readonly 'part:shadcn:tianshu-graph-toolbar': 'TianshuGraphToolbarPart'
  readonly 'part:shadcn:alert-dialog-action': 'ShadcnAlertDialogAction'
  readonly 'part:shadcn:tianshu-table-skeleton': 'TianshuTableSkeletonPart'
  readonly 'part:shadcn:tianshu-delivery-pipeline': 'TianshuDeliveryPipelinePart'
  readonly 'part:shadcn:table-row': 'ShadcnTableRow'
  readonly 'part:shadcn:card-content': 'ShadcnCardContent'
  readonly 'part:shadcn:calendar-day': 'ShadcnCalendarDay'
  readonly 'part:shadcn:pagination-ellipsis': 'ShadcnPaginationEllipsis'
  readonly 'part:shadcn:link-button': 'ShadcnLinkButton'
  readonly 'part:shadcn:tianshu-alert': 'TianshuAlertPart'
  readonly 'part:shadcn:tianshu-graph-inspector': 'TianshuGraphInspectorPart'
  readonly 'part:shadcn:card-description': 'ShadcnCardDescription'
  readonly 'part:shadcn:tooltip-content': 'ShadcnTooltipContent'
  readonly 'part:shadcn:cell-select': 'ShadcnCellSelect'
  readonly 'part:shadcn:toggle-group-item': 'ShadcnToggleGroupItem'
  readonly 'part:shadcn:tabs-content': 'ShadcnTabsContent'
  readonly 'part:shadcn:badge': 'ShadcnBadge'
  readonly 'part:shadcn:tianshu-app-shell': 'TianshuAppShellPart'
  readonly 'part:layout:scale-region': 'LayoutScaleRegion'
  readonly 'part:layout:splitter': 'LayoutSplitter'
  readonly 'part:layout:native-region': 'LayoutNativeRegion'
  readonly 'part:layout:card-region': 'LayoutCardRegion'
  readonly 'part:layout:region': 'LayoutRegion'
  readonly 'part:layout:shell-grid': 'LayoutShellGrid'
  readonly 'part:layout:control': 'LayoutControlAction' | 'LayoutControl'
  readonly 'part:layout:grid': 'LayoutGrid'
  readonly 'part:motion:stage': 'MotionStage'
  readonly 'part:graphics:transition': 'GraphicsTransition'
  readonly 'part:graphics:dot-grid': 'GraphicsDotGrid'
  readonly 'part:graphics:trail': 'GraphicsTrail'
  readonly 'part:graphics:chart-glow': 'GraphicsChartGlow'
  readonly 'part:graphics:backdrop-blur': 'GraphicsBackdropBlur'
  readonly 'part:graphics:graph-map-3d': 'GraphicsGraphMap3d'
  readonly 'part:graphics:focus-glow': 'GraphicsFocusGlow'
  readonly 'part:graphics:three-scene': 'GraphicsThreeScene'
  readonly 'part:graphics:pulse': 'GraphicsPulse'
  readonly 'part:graphics:graph-control': 'GraphControlAction' | 'GraphicsGraphControl'
  readonly 'part:graphics:ripple': 'GraphicsRipple'
  readonly 'part:graphics:graph-map': 'GraphicsGraphMap'
  readonly 'part:graphics:grain': 'GraphicsGrain'
  readonly 'part:graphics:noise-field': 'GraphicsNoiseField'
  readonly 'part:graphics:orbital-field': 'GraphicsOrbitalField'
  readonly 'part:graphics:gradient-field': 'GraphicsGradientField'
  readonly 'part:graphics:radial-map': 'GraphicsRadialMap'
  readonly 'part:graphics:shader': 'GraphicsShader'
  readonly 'part:graphics:sheen': 'GraphicsSheen'
  readonly 'part:graphics:pivot-glow': 'GraphicsPivotGlow'
  readonly 'part:graphics:vignette': 'GraphicsVignette'
  readonly 'part:graphics:star-field': 'GraphicsStarField'
  readonly 'part:graphics:scene': 'GraphicsScene'
  readonly 'part:graphics:shimmer': 'GraphicsShimmer'
  readonly 'part:chart-echarts:chart': 'EChartsChart'
  readonly 'part:chart-vega:chart': 'VegaChart'
  readonly 'part:chart-lightweight:chart': 'LightweightChart'
  readonly 'part:chart-recharts:chart': 'RechartsChart'
  readonly 'part:router:outlet': 'RouterOutlet'
  readonly 'part:router:link': 'RouterLink'
  readonly 'hook:hooks-react:state': 'useReactState'
  readonly 'hook:hooks-react:optimistic': 'OptimisticMode' | 'useReactOptimistic'
  readonly 'hook:hooks-react:form-status': 'useReactFormStatus'
  readonly 'hook:hooks-react:deferred': 'useReactDeferred'
  readonly 'hook:hooks-react:action-state': 'useReactActionState'
  readonly 'hook:hooks-react:transition': 'useReactTransition'
  readonly 'hook:hooks-react:memo': 'useReactMemo'
  readonly 'hook:hooks-react:id': 'useReactId'
  readonly 'hook:hooks-react:callback': 'useReactCallback'
  readonly 'hook:hooks-ahooks:use-boolean': 'useBoolean'
  readonly 'hook:hooks-ahooks:use-throttle': 'useThrottle'
  readonly 'hook:hooks-ahooks:use-toggle': 'useToggle'
  readonly 'hook:hooks-ahooks:use-debounce': 'useDebounce'
  readonly 'hook:hooks-ahooks:use-countdown': 'useCountDown'
  readonly 'hook:hooks-ahooks:use-web-socket': 'useWebSocket'
  readonly 'hook:hooks-ahooks:use-local-storage-state': 'useLocalStorageState'
  readonly 'hook:hooks-ahooks:use-interval': 'useInterval'
}

export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]

export type IProjectEffectContextMap = {
  readonly 'admin-actions': {
    readonly detail: IProjectModel_admin_action_input
    readonly stores: { readonly 'admin-ui': IStoreHandle<IProjectStoreState_admin_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'product-save-action': {
    readonly detail: IProjectModel_product_save_input
    readonly stores: { readonly 'sku-editor': IStoreHandle<IProjectStoreState_sku_editor> }
    readonly resources: { readonly 'products-api': IProjectResourceMap['products-api'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<'SKU_CONFLICT'>
    readonly signal?: AbortSignal
  }
  readonly 'sku-actions': {
    readonly detail: IProjectModel_sku_action_input
    readonly stores: {
      readonly 'sku-editor': IStoreHandle<IProjectStoreState_sku_editor>
      readonly 'admin-ui': IStoreHandle<IProjectStoreState_admin_ui>
    }
    readonly resources: { readonly 'products-api': IProjectResourceMap['products-api'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<'SKU_CONFLICT'>
    readonly signal?: AbortSignal
  }
  readonly 'product-actions': {
    readonly detail: IProjectModel_product_action_input
    readonly stores: {
      readonly 'products-filter': IStoreHandle<IProjectStoreState_products_filter>
      readonly 'bulk-tray': IStoreHandle<IProjectStoreState_bulk_tray>
      readonly 'dialog-state': IStoreHandle<IProjectStoreState_dialog_state>
      readonly 'admin-ui': IStoreHandle<IProjectStoreState_admin_ui>
    }
    readonly resources: { readonly 'products-api': IProjectResourceMap['products-api'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'category-actions': {
    readonly detail: IProjectModel_category_action_input
    readonly stores: {
      readonly 'categories-view': IStoreHandle<IProjectStoreState_categories_view>
    }
    readonly resources: { readonly 'categories-api': IProjectResourceMap['categories-api'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'order-actions': {
    readonly detail: IProjectModel_order_action_input
    readonly stores: { readonly 'orders-view': IStoreHandle<IProjectStoreState_orders_view> }
    readonly resources: { readonly 'orders-api': IProjectResourceMap['orders-api'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<'ORDER_LOCKED'>
    readonly signal?: AbortSignal
  }
}

export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> =
  IProjectEffectContextMap[Id]

export type IProjectDeriveDepsMap = {
  readonly 'category-form-values': {
    readonly 'categories-view': IProjectStoreState_categories_view
  }
  readonly 'sku-linked-fields': { readonly 'sku-editor': IProjectStoreState_sku_editor }
  readonly 'promo-metrics': { readonly 'promo-campaign': IProjectStoreState_promo_campaign }
  readonly 'category-tree': { readonly 'categories-view': IProjectStoreState_categories_view }
  readonly 'products-page-window': {
    readonly 'products-filter': IProjectStoreState_products_filter
  }
  readonly 'sku-cartesian': { readonly 'sku-editor': IProjectStoreState_sku_editor }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
