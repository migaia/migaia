// GENERATED project types for acme/product-admin. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId = "bulk-tray" | "categories-view" | "orders-view" | "admin-ui" | "sku-editor" | "promo-campaign" | "products-filter" | "dialog-state"
export type IProjectDeriveId = "category-form-values" | "sku-linked-fields" | "promo-metrics" | "category-tree" | "sku-cartesian"
export type IProjectResourceId = "categories-api" | "orders-api" | "products-api" | "dashboard-api"
export type IProjectEffectId = "admin-actions" | "product-save-action" | "sku-actions" | "product-actions" | "category-actions" | "order-actions"
export type IProjectPartId = "operator-locale-badge" | "operator-currency-badge" | "react-bits:aurora-background" | "react-bits:spotlight-card" | "sku-picker-control" | "category-transfer-slot" | "react-bits:shiny-text" | "ui-lib:stock-pill" | "ui-lib:price-tag" | "shadcn:tabs" | "shadcn:kbd" | "shadcn:live-region" | "shadcn:drawer" | "shadcn:pagination" | "shadcn:tooltip" | "shadcn:input-otp" | "shadcn:section" | "shadcn:calendar" | "shadcn:card" | "shadcn:navigation-menu" | "shadcn:cell-input" | "shadcn:empty" | "shadcn:menubar" | "shadcn:progress" | "shadcn:alert-dialog" | "shadcn:input" | "shadcn:alert" | "shadcn:accordion" | "shadcn:skeleton" | "shadcn:separator" | "shadcn:toast" | "shadcn:hover-card" | "shadcn:checkbox" | "shadcn:table-header" | "shadcn:label" | "shadcn:dropdown-menu" | "shadcn:slider" | "shadcn:spinner" | "shadcn:carousel" | "shadcn:table-body" | "shadcn:toggle-group" | "shadcn:context-menu" | "shadcn:toggle" | "shadcn:dialog" | "shadcn:popover" | "shadcn:textarea" | "shadcn:button" | "shadcn:scroll-area" | "shadcn:table" | "shadcn:collapsible" | "shadcn:table-head" | "shadcn:table-cell" | "shadcn:avatar" | "shadcn:aspect-ratio" | "shadcn:switch" | "shadcn:cell-number" | "shadcn:resizable" | "shadcn:cell-date" | "shadcn:field-error" | "shadcn:command" | "shadcn:radio-group" | "shadcn:text" | "shadcn:select" | "shadcn:stack" | "shadcn:breadcrumb" | "shadcn:sheet" | "shadcn:table-row" | "shadcn:cell-select" | "shadcn:badge" | "layout:splitter" | "layout:region" | "layout:shell-grid" | "motion:stage" | "graphics:three-scene" | "graphics:graph-map" | "graphics:shader" | "graphics:scene" | "chart-echarts:chart" | "chart-vega:chart" | "chart-lightweight:chart" | "chart-recharts:chart" | "router:outlet" | "router:link"
export type IProjectContextId = "compat-brand" | "density-prefs" | "operator-prefs"

export type IProjectModel_new_product_zod = {
  readonly "productType": string
  readonly "name": string
  readonly "sku": string
  readonly "categoryId": string
  readonly "price": number
  readonly "shippingMethod"?: string
  readonly "weight"?: number
  readonly "carrierId"?: string
  readonly "licenseType"?: string
  readonly "downloadUrl"?: string
  readonly "seatCount"?: number
  readonly "expiryDate"?: string
  readonly "durationMinutes"?: number
  readonly "supportTier"?: string
  readonly "bundleSkus"?: readonly unknown[]
}
export type IProjectModel_spu_edit_zod = {
  readonly "name": string
  readonly "sku": string
  readonly "brand": string
  readonly "categoryId": string
  readonly "price": number
  readonly "stock": number
  readonly "status": string
}
export type IProjectModel_new_product_valibot = {
  readonly "productType": string
  readonly "name": string
  readonly "sku": string
  readonly "categoryId": string
  readonly "price": number
  readonly "shippingMethod"?: string
  readonly "weight"?: number
  readonly "carrierId"?: string
  readonly "licenseType"?: string
  readonly "downloadUrl"?: string
  readonly "seatCount"?: number
  readonly "expiryDate"?: string
  readonly "durationMinutes"?: number
  readonly "supportTier"?: string
  readonly "bundleSkus"?: readonly unknown[]
}
export type IProjectModel_category_valibot = {
  readonly "id": string
  readonly "name": string
  readonly "attributesText": string
  readonly "variationsText": string
}

export type IProjectStoreState_bulk_tray = { readonly "selected": Record<string, unknown>; readonly "count": number; readonly "lastBulkAction": string }
export type IProjectStoreState_categories_view = { readonly "nodes": readonly ({ readonly "id": string; readonly "name": string; readonly "parentId": null; readonly "attributes": readonly (string)[]; readonly "variations": readonly (string)[]; readonly "productIds": readonly unknown[] })[]; readonly "selectedId": string; readonly "selectedName": string; readonly "attributes": readonly (string)[]; readonly "variations": readonly (string)[]; readonly "linkedProductIds": readonly (string)[]; readonly "availableProducts": readonly ({ readonly "id": string; readonly "name": string })[]; readonly "saveNote": string; readonly "draftName": string }
export type IProjectStoreState_orders_view = { readonly "status": string; readonly "visibleCount": number; readonly "caughtCode": string; readonly "lastAction": string; readonly "search": string }
export type IProjectStoreState_admin_ui = { readonly "currency": string; readonly "locale": string; readonly "theme": string; readonly "brandName": string; readonly "density": string; readonly "lastClipboard": string; readonly "storefrontUrl": string; readonly "newProductResult": string }
export type IProjectStoreState_sku_editor = Record<string, unknown>
export type IProjectStoreState_promo_campaign = { readonly "headline": string; readonly "shaderSpeed": number; readonly "motionPreset": string; readonly "reducedMotion": boolean; readonly "animRuns": number }
export type IProjectStoreState_products_filter = { readonly "promotion": string; readonly "gift": string; readonly "minPrice": string; readonly "maxPrice": string; readonly "category": string; readonly "listingTime": string; readonly "promoTime": string; readonly "stock": string; readonly "banned": string; readonly "search": string; readonly "pageIndex": number; readonly "pageSize": number; readonly "exportProgress": number; readonly "exportStatus": string; readonly "dialogEngine": string; readonly "dialogOpen": boolean }
export type IProjectStoreState_dialog_state = { readonly "open": boolean; readonly "engine": string; readonly "lastSubmitted": string }

export type IProjectStoreStateMap = {
  readonly "bulk-tray": IProjectStoreState_bulk_tray
  readonly "categories-view": IProjectStoreState_categories_view
  readonly "orders-view": IProjectStoreState_orders_view
  readonly "admin-ui": IProjectStoreState_admin_ui
  readonly "sku-editor": IProjectStoreState_sku_editor
  readonly "promo-campaign": IProjectStoreState_promo_campaign
  readonly "products-filter": IProjectStoreState_products_filter
  readonly "dialog-state": IProjectStoreState_dialog_state
}

export type IProjectResourceMap = {
  readonly "categories-api": { readonly "list": (args?: unknown) => Promise<unknown>; readonly "save": (args?: unknown) => Promise<unknown>; readonly "carriers": (args?: unknown) => Promise<unknown> }
  readonly "orders-api": { readonly "list": (args?: unknown) => Promise<unknown>; readonly "advance": (args?: unknown) => Promise<unknown>; readonly "setQuery": (args?: unknown) => Promise<unknown> }
  readonly "products-api": { readonly "list": (args?: unknown) => Promise<unknown>; readonly "detail": (args?: unknown) => Promise<unknown>; readonly "create": (args?: unknown) => Promise<unknown>; readonly "save": (args?: unknown) => Promise<unknown>; readonly "setQuery": (args?: unknown) => Promise<unknown> }
  readonly "dashboard-api": { readonly "summary": (args?: unknown) => Promise<unknown>; readonly "refresh": (args?: unknown) => Promise<unknown> }
}

export type IProjectUnitExports = {
  readonly "store:bulk-tray": "initialBulkTray"
  readonly "store:categories-view": "initialCategoriesView"
  readonly "store:orders-view": "initialOrdersView" | "ordersReducer"
  readonly "store:admin-ui": "initialAdminUi"
  readonly "store:sku-editor": "initialSkuEditor"
  readonly "store:promo-campaign": "initialPromoCampaign" | "promoReducer"
  readonly "store:products-filter": "initialProductsFilter"
  readonly "store:dialog-state": "initialDialogState"
  readonly "derive:category-form-values": "computeCategoryFormValues"
  readonly "derive:sku-linked-fields": "computeSkuLinkedFields"
  readonly "derive:promo-metrics": "computePromoMetrics"
  readonly "derive:category-tree": "buildCategoryTree"
  readonly "derive:sku-cartesian": "computeSkuCartesian"
  readonly "resource:categories-api": "fetchCategories" | "fetchCarriers" | "saveCategoryOp"
  readonly "resource:orders-api": "fetchOrdersList" | "syncOrdersQuery" | "advanceOrderOp"
  readonly "resource:products-api": "buildProductsQueryString" | "fetchProductsList" | "fetchProductDetail" | "syncProductsQuery" | "createProductOp" | "saveProductOp"
  readonly "resource:dashboard-api": "fetchDashboardSummary" | "refreshDashboardOp"
  readonly "effect:admin-actions": "runAdminAction"
  readonly "effect:product-save-action": "runProductSaveAction"
  readonly "effect:sku-actions": "runSkuAction"
  readonly "effect:product-actions": "runProductAction"
  readonly "effect:category-actions": "runCategoryAction"
  readonly "effect:order-actions": "runOrderAction"
  readonly "errors:admin-errors": never
  readonly "context:compat-brand": never
  readonly "context:density-prefs": never
  readonly "context:operator-prefs": never
  readonly "model:new-product-zod": "newProductZodSchema" | "NEW_PRODUCT_BRANCH_FIELDS"
  readonly "model:spu-edit-zod": "spuEditZodSchema" | "formatSpuPrice" | "parseSpuPrice"
  readonly "model:new-product-valibot": "newProductValibotSchema"
  readonly "model:category-valibot": "categoryValibotSchema"
  readonly "messages:errors": "errorMessages"
  readonly "messages:admin": "adminMessages"
  readonly "theme:tianshu": never
  readonly "part:operator-locale-badge": "OperatorLocaleBadge"
  readonly "part:operator-currency-badge": "OperatorCurrencyBadge"
  readonly "part:react-bits:aurora-background": "AuroraBackground"
  readonly "part:react-bits:spotlight-card": "SpotlightCard"
  readonly "part:sku-picker-control": "SkuPickerControl"
  readonly "part:category-transfer-slot": "CategoryTransferSlot"
  readonly "part:react-bits:shiny-text": "ShinyText"
  readonly "part:ui-lib:stock-pill": "StockPill"
  readonly "part:ui-lib:price-tag": "PriceTag"
  readonly "part:shadcn:tabs": "ShadcnTabs"
  readonly "part:shadcn:kbd": "ShadcnKbd"
  readonly "part:shadcn:live-region": "ShadcnLiveRegion"
  readonly "part:shadcn:drawer": "ShadcnDrawer"
  readonly "part:shadcn:pagination": "ShadcnPagination"
  readonly "part:shadcn:tooltip": "ShadcnTooltip"
  readonly "part:shadcn:input-otp": "ShadcnInputOtp"
  readonly "part:shadcn:section": "ShadcnSection"
  readonly "part:shadcn:calendar": "ShadcnCalendar"
  readonly "part:shadcn:card": "ShadcnCard"
  readonly "part:shadcn:navigation-menu": "ShadcnNavigationMenu"
  readonly "part:shadcn:cell-input": "ShadcnCellInput"
  readonly "part:shadcn:empty": "ShadcnEmpty"
  readonly "part:shadcn:menubar": "ShadcnMenubar"
  readonly "part:shadcn:progress": "ShadcnProgress"
  readonly "part:shadcn:alert-dialog": "ShadcnAlertDialog"
  readonly "part:shadcn:input": "ShadcnInput"
  readonly "part:shadcn:alert": "ShadcnAlert"
  readonly "part:shadcn:accordion": "ShadcnAccordion"
  readonly "part:shadcn:skeleton": "ShadcnSkeleton"
  readonly "part:shadcn:separator": "ShadcnSeparator"
  readonly "part:shadcn:toast": "ShadcnToast"
  readonly "part:shadcn:hover-card": "ShadcnHoverCard"
  readonly "part:shadcn:checkbox": "ShadcnCheckbox"
  readonly "part:shadcn:table-header": "ShadcnTableHeader"
  readonly "part:shadcn:label": "ShadcnLabel"
  readonly "part:shadcn:dropdown-menu": "ShadcnDropdownMenu"
  readonly "part:shadcn:slider": "ShadcnSlider"
  readonly "part:shadcn:spinner": "ShadcnSpinner"
  readonly "part:shadcn:carousel": "ShadcnCarousel"
  readonly "part:shadcn:table-body": "ShadcnTableBody"
  readonly "part:shadcn:toggle-group": "ShadcnToggleGroup"
  readonly "part:shadcn:context-menu": "ShadcnContextMenu"
  readonly "part:shadcn:toggle": "ShadcnToggle"
  readonly "part:shadcn:dialog": "ShadcnDialog"
  readonly "part:shadcn:popover": "ShadcnPopover"
  readonly "part:shadcn:textarea": "ShadcnTextarea"
  readonly "part:shadcn:button": "ShadcnButton"
  readonly "part:shadcn:scroll-area": "ShadcnScrollArea"
  readonly "part:shadcn:table": "ShadcnTable"
  readonly "part:shadcn:collapsible": "ShadcnCollapsible"
  readonly "part:shadcn:table-head": "ShadcnTableHead"
  readonly "part:shadcn:table-cell": "ShadcnTableCell"
  readonly "part:shadcn:avatar": "ShadcnAvatar"
  readonly "part:shadcn:aspect-ratio": "ShadcnAspectRatio"
  readonly "part:shadcn:switch": "ShadcnSwitch"
  readonly "part:shadcn:cell-number": "ShadcnCellNumber"
  readonly "part:shadcn:resizable": "ShadcnResizable"
  readonly "part:shadcn:cell-date": "ShadcnCellDate"
  readonly "part:shadcn:field-error": "ShadcnFieldError"
  readonly "part:shadcn:command": "ShadcnCommand"
  readonly "part:shadcn:radio-group": "ShadcnRadioGroup"
  readonly "part:shadcn:text": "ShadcnText"
  readonly "part:shadcn:select": "ShadcnSelect"
  readonly "part:shadcn:stack": "ShadcnStack"
  readonly "part:shadcn:breadcrumb": "ShadcnBreadcrumb"
  readonly "part:shadcn:sheet": "ShadcnSheet"
  readonly "part:shadcn:table-row": "ShadcnTableRow"
  readonly "part:shadcn:cell-select": "ShadcnCellSelect"
  readonly "part:shadcn:badge": "ShadcnBadge"
  readonly "part:layout:splitter": "LayoutSplitter"
  readonly "part:layout:region": "LayoutRegion"
  readonly "part:layout:shell-grid": "SHELL_GRID_REGIONS" | "LayoutShellGrid"
  readonly "part:motion:stage": "MotionStage"
  readonly "part:graphics:three-scene": "GraphicsThreeScene"
  readonly "part:graphics:graph-map": "GraphicsGraphMap"
  readonly "part:graphics:shader": "GraphicsShader"
  readonly "part:graphics:scene": "GraphicsScene"
  readonly "part:chart-echarts:chart": "EChartsChart"
  readonly "part:chart-vega:chart": "VegaChart"
  readonly "part:chart-lightweight:chart": "LightweightChart"
  readonly "part:chart-recharts:chart": "RechartsChart"
  readonly "part:router:outlet": "RouterOutlet"
  readonly "part:router:link": "RouterLink"
  readonly "hook:hooks-react:state": "useReactState"
  readonly "hook:hooks-react:optimistic": "OptimisticMode" | "useReactOptimistic"
  readonly "hook:hooks-react:form-status": "useReactFormStatus"
  readonly "hook:hooks-react:deferred": "useReactDeferred"
  readonly "hook:hooks-react:action-state": "useReactActionState"
  readonly "hook:hooks-react:transition": "useReactTransition"
  readonly "hook:hooks-react:memo": "useReactMemo"
  readonly "hook:hooks-react:id": "useReactId"
  readonly "hook:hooks-react:callback": "useReactCallback"
  readonly "hook:hooks-ahooks:use-boolean": "useBoolean"
  readonly "hook:hooks-ahooks:use-throttle": "useThrottle"
  readonly "hook:hooks-ahooks:use-toggle": "useToggle"
  readonly "hook:hooks-ahooks:use-debounce": "useDebounce"
  readonly "hook:hooks-ahooks:use-countdown": "useCountDown"
  readonly "hook:hooks-ahooks:use-web-socket": "useWebSocket"
  readonly "hook:hooks-ahooks:use-local-storage-state": "useLocalStorageState"
  readonly "hook:hooks-ahooks:use-interval": "useInterval"
}

export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]

export type IProjectEffectContextMap = {
  readonly "admin-actions": { readonly detail: unknown; readonly stores: { readonly "admin-ui": IStoreHandle<IProjectStoreState_admin_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "product-save-action": { readonly detail: unknown; readonly stores: { readonly "sku-editor": IStoreHandle<IProjectStoreState_sku_editor> }; readonly resources: { readonly "products-api": IProjectResourceMap["products-api"] }; readonly features?: {  }; readonly raise: IErrorRaiser<"SKU_CONFLICT">; readonly signal?: AbortSignal }
  readonly "sku-actions": { readonly detail: unknown; readonly stores: { readonly "sku-editor": IStoreHandle<IProjectStoreState_sku_editor>; readonly "admin-ui": IStoreHandle<IProjectStoreState_admin_ui> }; readonly resources: { readonly "products-api": IProjectResourceMap["products-api"] }; readonly features?: {  }; readonly raise: IErrorRaiser<"SKU_CONFLICT">; readonly signal?: AbortSignal }
  readonly "product-actions": { readonly detail: unknown; readonly stores: { readonly "products-filter": IStoreHandle<IProjectStoreState_products_filter>; readonly "bulk-tray": IStoreHandle<IProjectStoreState_bulk_tray>; readonly "dialog-state": IStoreHandle<IProjectStoreState_dialog_state>; readonly "admin-ui": IStoreHandle<IProjectStoreState_admin_ui> }; readonly resources: { readonly "products-api": IProjectResourceMap["products-api"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "category-actions": { readonly detail: unknown; readonly stores: { readonly "categories-view": IStoreHandle<IProjectStoreState_categories_view> }; readonly resources: { readonly "categories-api": IProjectResourceMap["categories-api"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "order-actions": { readonly detail: unknown; readonly stores: { readonly "orders-view": IStoreHandle<IProjectStoreState_orders_view> }; readonly resources: { readonly "orders-api": IProjectResourceMap["orders-api"] }; readonly features?: {  }; readonly raise: IErrorRaiser<"ORDER_LOCKED">; readonly signal?: AbortSignal }
}

export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> = IProjectEffectContextMap[Id]

export type IProjectDeriveDepsMap = {
  readonly "category-form-values": { readonly "categories-view": IProjectStoreState_categories_view }
  readonly "sku-linked-fields": { readonly "sku-editor": IProjectStoreState_sku_editor }
  readonly "promo-metrics": { readonly "promo-campaign": IProjectStoreState_promo_campaign }
  readonly "category-tree": { readonly "categories-view": IProjectStoreState_categories_view }
  readonly "sku-cartesian": { readonly "sku-editor": IProjectStoreState_sku_editor }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
