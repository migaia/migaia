// GENERATED project types for migaia/part-console. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId = "forms" | "session"
export type IProjectDeriveId = "session-summary"
export type IProjectResourceId = "catalog"
export type IProjectEffectId = "console-action" | "auth-action"
export type IProjectPartId = "console-builds-view" | "console-auth-form" | "console-auth-field" | "status-pill" | "console-assets-view" | "console-history-view" | "console-not-found" | "console-project-map" | "console-data-view" | "console-profile-view" | "console-tenant-home" | "console-tenant-settings-view" | "console-shell" | "console-presets-view" | "console-workspace-view" | "console-materials-view" | "console-members-view" | "console-audit-view" | "shadcn:tianshu-event-chain" | "shadcn:tabs" | "shadcn:tianshu-form-field" | "shadcn:kbd" | "shadcn:live-region" | "shadcn:drawer" | "shadcn:pagination" | "shadcn:tianshu-tenant-menu" | "shadcn:tianshu-list-page" | "shadcn:tianshu-activity-timeline" | "shadcn:tooltip" | "shadcn:input-otp" | "shadcn:tianshu-project-card" | "shadcn:section" | "shadcn:calendar" | "shadcn:card" | "shadcn:navigation-menu" | "shadcn:tianshu-stat-strip" | "shadcn:cell-input" | "shadcn:empty" | "shadcn:menubar" | "shadcn:progress" | "shadcn:tianshu-settings-section" | "shadcn:alert-dialog" | "shadcn:tianshu-form-footer" | "shadcn:tianshu-project-tabs" | "shadcn:input" | "shadcn:alert" | "shadcn:accordion" | "shadcn:skeleton" | "shadcn:separator" | "shadcn:tianshu-danger-zone" | "shadcn:toast" | "shadcn:tianshu-editor-layout" | "shadcn:tianshu-header-bar" | "shadcn:hover-card" | "shadcn:tianshu-toast-stack" | "shadcn:tianshu-rail-tree" | "shadcn:checkbox" | "shadcn:table-header" | "shadcn:label" | "shadcn:tianshu-empty-state" | "shadcn:dropdown-menu" | "shadcn:slider" | "shadcn:spinner" | "shadcn:carousel" | "shadcn:tianshu-inspector-section" | "shadcn:tianshu-dialog" | "shadcn:table-body" | "shadcn:tianshu-data-table" | "shadcn:toggle-group" | "shadcn:context-menu" | "shadcn:toggle" | "shadcn:dialog" | "shadcn:tianshu-map-panel" | "shadcn:popover" | "shadcn:textarea" | "shadcn:tianshu-auth-split" | "shadcn:button" | "shadcn:scroll-area" | "shadcn:table" | "shadcn:tianshu-avatar-menu" | "shadcn:collapsible" | "shadcn:table-head" | "shadcn:table-cell" | "shadcn:avatar" | "shadcn:aspect-ratio" | "shadcn:switch" | "shadcn:tianshu-segmented-control" | "shadcn:cell-number" | "shadcn:tianshu-editor-bar" | "shadcn:resizable" | "shadcn:cell-date" | "shadcn:field-error" | "shadcn:command" | "shadcn:radio-group" | "shadcn:text" | "shadcn:select" | "shadcn:stack" | "shadcn:breadcrumb" | "shadcn:tianshu-preset-cards" | "shadcn:tianshu-page-head" | "shadcn:sheet" | "shadcn:tianshu-table-skeleton" | "shadcn:tianshu-delivery-pipeline" | "shadcn:table-row" | "shadcn:tianshu-alert" | "shadcn:cell-select" | "shadcn:badge" | "shadcn:tianshu-app-shell" | "graphics:dot-grid" | "graphics:trail" | "graphics:three-scene" | "graphics:pulse" | "graphics:graph-map" | "graphics:grain" | "graphics:gradient-field" | "graphics:radial-map" | "graphics:shader" | "graphics:sheen" | "graphics:pivot-glow" | "graphics:star-field" | "graphics:scene" | "layout:splitter" | "layout:region" | "layout:shell-grid" | "router:outlet" | "router:link" | "studio:library-browser" | "studio:audit-table" | "studio:code-block" | "studio:status-badge" | "studio:member-list" | "studio:canvas" | "studio:outline" | "studio:command-bar" | "studio:release-pipeline"
export type IProjectContextId = never

export type IProjectModel_console_action_input = {
  readonly "action"?: string
  readonly "mode"?: string
  readonly "rowId"?: string
  readonly "fieldId"?: string
  readonly "newProjectId"?: string
}
export type IProjectModel_project_model = {
  readonly "newProjectId": string
  readonly "newProjectTitle": string
  readonly "newProjectPreset"?: string
}
export type IProjectModel_catalog_scope_query = {
  readonly "tenant"?: string
  readonly "workspace"?: string
  readonly "project"?: string
}
export type IProjectModel_login_model = {
  readonly "loginEmail": string
  readonly "loginPassword": string
}
export type IProjectModel_auth_action_input = {
  readonly "action"?: string
}
export type IProjectModel_catalog_mutation_result = {
  readonly "output"?: Readonly<Record<string, unknown>>
  readonly "error"?: Readonly<Record<string, unknown>>
}
export type IProjectModel_catalog_mutation_input = {
  readonly "path": string
  readonly "payload": Readonly<Record<string, unknown>>
}
export type IProjectModel_catalog_list_result = {
  readonly "items": readonly unknown[]
}
export type IProjectModel_catalog_me_result = {
  readonly "user"?: Readonly<Record<string, unknown>>
  readonly "tenants"?: readonly unknown[]
}
export type IProjectModel_catalog_map_result = {
  readonly "nodes": readonly unknown[]
  readonly "edges": readonly unknown[]
}
export type IProjectModel_action_result = {
  readonly "ok": boolean
  readonly "message"?: string
}

export type IProjectStoreState_forms = { readonly "newTenantName": string; readonly "renameTenantName": string; readonly "inviteEmail": string; readonly "inviteRole": string; readonly "inviteRows": readonly ({ readonly "id": string; readonly "email": string; readonly "role": string })[]; readonly "newWorkspaceId": string; readonly "newWorkspaceTitle": string; readonly "newProjectId": string; readonly "newProjectTitle": string; readonly "newProjectPreset": string; readonly "projectIdError": string; readonly "copySourceProject": string; readonly "copyTargetProject": string; readonly "copyTargetTitle": string; readonly "presetId": string; readonly "presetName": string; readonly "presetStyle": string; readonly "presetBaseColor": string; readonly "presetRadius": string; readonly "presetFields": readonly ({ readonly "id": string; readonly "key": string; readonly "value": string })[]; readonly "newLibraryId": string; readonly "newLibraryScope": string; readonly "materialView": string; readonly "promoteFromEnv": string; readonly "promoteToEnv": string; readonly "rollbackEnv": string; readonly "tokenName": string }
export type IProjectStoreState_session = Record<string, unknown>

export type IProjectStoreStateMap = {
  readonly "forms": IProjectStoreState_forms
  readonly "session": IProjectStoreState_session
}

export type IProjectResourceMap = {
  readonly "catalog": { readonly "me": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_me_result>; readonly "workspaces": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "projects": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "members": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "presets": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "materials": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "builds": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "outbox": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "audit": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_list_result>; readonly "projectMap": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_map_result>; readonly "mutate": (args?: IProjectModel_catalog_mutation_input) => Promise<IProjectModel_catalog_mutation_result>; readonly "logout": (args?: IProjectModel_catalog_scope_query) => Promise<IProjectModel_catalog_mutation_result> }
}

export type IProjectUnitExports = {
  readonly "store:forms": "initialConsoleForms"
  readonly "store:session": "initialSession"
  readonly "derive:session-summary": "computeSessionSummary"
  readonly "resource:catalog": "fetchMe" | "fetchWorkspaces" | "fetchProjects" | "fetchMembers" | "fetchPresets" | "fetchMaterials" | "fetchBuilds" | "fetchOutbox" | "fetchAudit" | "fetchProjectMap" | "runCatalogMutation" | "runCatalogLogout"
  readonly "effect:console-action": "runConsoleAction"
  readonly "effect:auth-action": "runAuthAction"
  readonly "model:console-action-input": never
  readonly "model:project-model": never
  readonly "model:catalog-scope-query": never
  readonly "model:login-model": never
  readonly "model:auth-action-input": never
  readonly "model:catalog-mutation-result": never
  readonly "model:catalog-mutation-input": never
  readonly "model:catalog-list-result": never
  readonly "model:catalog-me-result": never
  readonly "model:catalog-map-result": never
  readonly "model:action-result": never
  readonly "helper:error-messages": "localizeCatalogError"
  readonly "helper:shell-data": "SHELL_STYLES" | "parseMePayload" | "formatTenantName" | "parseWorkspaces" | "parseProjects" | "handleNavClick" | "makeSpaClick" | "filterNavItems" | "invertBoolean" | "applyAndSaveTheme" | "applyAndSaveLocale" | "handlePaletteEnter" | "ShellShortcutBinder" | "buildRailWorkspaces" | "buildTenantMenuPages" | "buildTenantMenuItems" | "buildHeaderCrumbs" | "deriveShellModel"
  readonly "helper:home-views-data": "SLUG_PATTERN" | "deriveSlugFromTitle" | "parseTenantContext" | "normalizeHomeWorkspaces" | "normalizeHomeProjects" | "normalizeHomeActivity" | "buildPresetCards" | "submitWorkspaceDialog" | "submitProjectDialog"
  readonly "helper:project-tabs": "ConsoleProjectTabs"
  readonly "helper:project-map-data": "COPY_SLUG_PATTERN" | "DISCLOSURE_BTN_STYLE" | "defaultProjectGraph" | "sanitizeGraphData" | "resolveProjectTitle" | "deriveCopySlug" | "buildMapLegend" | "formatGraphSummary" | "submitCopyProjectDialog" | "IGraphMapNode"
  readonly "helper:format": "bcp47Locale" | "formatDateTime" | "formatRelativeTime" | "formatAuditSentence" | "formatNumber" | "formatBytes"
  readonly "helper:preferences": "ConsoleThemeMode" | "ConsoleLocale" | "systemPrefersDark" | "resolveEffectiveTheme" | "applyThemeMode" | "readThemePreference" | "saveThemePreference" | "readLocalePreference" | "saveLocalePreference" | "saveLastTenant" | "readLastTenant" | "navigateTo"
  readonly "helper:shell-palette": "ConsoleHeaderUtilities" | "ConsoleCommandPalette" | "ConsoleShellRail"
  readonly "helper:list-views-data": "normalizeBuildBucket" | "resolveBuildProjectTitle" | "filterBuildRows" | "derivePresetSlug" | "filterPresets" | "filterVersions" | "mergeCurrentUserMember" | "filterMembers" | "filterMaterials" | "filterAssets" | "filterDataUnits" | "copyAssetBinding" | "resolveSettingsTenantName" | "submitSimpleForm"
  readonly "helper:console-dialogs": "buildProjectPipelineSteps" | "CopyProjectDialog" | "CreateWorkspaceDialog" | "CreateProjectDialog"
  readonly "messages:console": "consoleMessages" | "tConsole"
  readonly "theme:tianshu": never
  readonly "part:console-builds-view": "ConsoleBuildsView"
  readonly "part:console-auth-form": "ConsoleAuthForm"
  readonly "part:console-auth-field": "ConsoleAuthField"
  readonly "part:status-pill": "StatusPill"
  readonly "part:console-assets-view": "ConsoleAssetsView"
  readonly "part:console-history-view": "ConsoleHistoryView"
  readonly "part:console-not-found": "ConsoleNotFound"
  readonly "part:console-project-map": "ConsoleProjectMap"
  readonly "part:console-data-view": "ConsoleDataView"
  readonly "part:console-profile-view": "ConsoleProfileView"
  readonly "part:console-tenant-home": "ConsoleTenantHome"
  readonly "part:console-tenant-settings-view": "ConsoleTenantSettingsView"
  readonly "part:console-shell": "ConsoleShell"
  readonly "part:console-presets-view": "ConsolePresetsView"
  readonly "part:console-workspace-view": "ConsoleWorkspaceView"
  readonly "part:console-materials-view": "ConsoleMaterialsView"
  readonly "part:console-members-view": "ConsoleMembersView"
  readonly "part:console-audit-view": "ConsoleAuditView"
  readonly "part:shadcn:tianshu-event-chain": "TianshuEventChainPart"
  readonly "part:shadcn:tabs": "ShadcnTabs"
  readonly "part:shadcn:tianshu-form-field": "TianshuFormFieldPart"
  readonly "part:shadcn:kbd": "ShadcnKbd"
  readonly "part:shadcn:live-region": "ShadcnLiveRegion"
  readonly "part:shadcn:drawer": "ShadcnDrawer"
  readonly "part:shadcn:pagination": "ShadcnPagination"
  readonly "part:shadcn:tianshu-tenant-menu": "TianshuTenantMenuPart"
  readonly "part:shadcn:tianshu-list-page": "TianshuListPagePart"
  readonly "part:shadcn:tianshu-activity-timeline": "TianshuActivityTimelinePart"
  readonly "part:shadcn:tooltip": "ShadcnTooltip"
  readonly "part:shadcn:input-otp": "ShadcnInputOtp"
  readonly "part:shadcn:tianshu-project-card": "TianshuProjectCardPart"
  readonly "part:shadcn:section": "ShadcnSection"
  readonly "part:shadcn:calendar": "ShadcnCalendar"
  readonly "part:shadcn:card": "ShadcnCard"
  readonly "part:shadcn:navigation-menu": "ShadcnNavigationMenu"
  readonly "part:shadcn:tianshu-stat-strip": "TianshuStatStripPart"
  readonly "part:shadcn:cell-input": "ShadcnCellInput"
  readonly "part:shadcn:empty": "ShadcnEmpty"
  readonly "part:shadcn:menubar": "ShadcnMenubar"
  readonly "part:shadcn:progress": "ShadcnProgress"
  readonly "part:shadcn:tianshu-settings-section": "TianshuSettingsSectionPart"
  readonly "part:shadcn:alert-dialog": "ShadcnAlertDialog"
  readonly "part:shadcn:tianshu-form-footer": "TianshuFormFooterPart"
  readonly "part:shadcn:tianshu-project-tabs": "TianshuProjectTabsPart"
  readonly "part:shadcn:input": "ShadcnInput"
  readonly "part:shadcn:alert": "ShadcnAlert"
  readonly "part:shadcn:accordion": "ShadcnAccordion"
  readonly "part:shadcn:skeleton": "ShadcnSkeleton"
  readonly "part:shadcn:separator": "ShadcnSeparator"
  readonly "part:shadcn:tianshu-danger-zone": "TianshuDangerZonePart"
  readonly "part:shadcn:toast": "ShadcnToast"
  readonly "part:shadcn:tianshu-editor-layout": "TianshuEditorLayoutPart"
  readonly "part:shadcn:tianshu-header-bar": "TianshuHeaderBarPart"
  readonly "part:shadcn:hover-card": "ShadcnHoverCard"
  readonly "part:shadcn:tianshu-toast-stack": "TianshuToastStackPart"
  readonly "part:shadcn:tianshu-rail-tree": "TianshuRailTreePart"
  readonly "part:shadcn:checkbox": "ShadcnCheckbox"
  readonly "part:shadcn:table-header": "ShadcnTableHeader"
  readonly "part:shadcn:label": "ShadcnLabel"
  readonly "part:shadcn:tianshu-empty-state": "TianshuEmptyStatePart"
  readonly "part:shadcn:dropdown-menu": "ShadcnDropdownMenu"
  readonly "part:shadcn:slider": "ShadcnSlider"
  readonly "part:shadcn:spinner": "ShadcnSpinner"
  readonly "part:shadcn:carousel": "ShadcnCarousel"
  readonly "part:shadcn:tianshu-inspector-section": "TianshuInspectorSectionPart"
  readonly "part:shadcn:tianshu-dialog": "TianshuDialogPart"
  readonly "part:shadcn:table-body": "ShadcnTableBody"
  readonly "part:shadcn:tianshu-data-table": "TianshuDataTablePart"
  readonly "part:shadcn:toggle-group": "ShadcnToggleGroup"
  readonly "part:shadcn:context-menu": "ShadcnContextMenu"
  readonly "part:shadcn:toggle": "ShadcnToggle"
  readonly "part:shadcn:dialog": "ShadcnDialog"
  readonly "part:shadcn:tianshu-map-panel": "TianshuMapPanelPart"
  readonly "part:shadcn:popover": "ShadcnPopover"
  readonly "part:shadcn:textarea": "ShadcnTextarea"
  readonly "part:shadcn:tianshu-auth-split": "TianshuAuthSplitPart"
  readonly "part:shadcn:button": "ShadcnButton"
  readonly "part:shadcn:scroll-area": "ShadcnScrollArea"
  readonly "part:shadcn:table": "ShadcnTable"
  readonly "part:shadcn:tianshu-avatar-menu": "TianshuAvatarMenuPart"
  readonly "part:shadcn:collapsible": "ShadcnCollapsible"
  readonly "part:shadcn:table-head": "ShadcnTableHead"
  readonly "part:shadcn:table-cell": "ShadcnTableCell"
  readonly "part:shadcn:avatar": "ShadcnAvatar"
  readonly "part:shadcn:aspect-ratio": "ShadcnAspectRatio"
  readonly "part:shadcn:switch": "ShadcnSwitch"
  readonly "part:shadcn:tianshu-segmented-control": "TianshuSegmentedControlPart"
  readonly "part:shadcn:cell-number": "ShadcnCellNumber"
  readonly "part:shadcn:tianshu-editor-bar": "TianshuEditorBarPart"
  readonly "part:shadcn:resizable": "ShadcnResizable"
  readonly "part:shadcn:cell-date": "ShadcnCellDate"
  readonly "part:shadcn:field-error": "ShadcnFieldError"
  readonly "part:shadcn:command": "ShadcnCommand"
  readonly "part:shadcn:radio-group": "ShadcnRadioGroup"
  readonly "part:shadcn:text": "ShadcnText"
  readonly "part:shadcn:select": "ShadcnSelect"
  readonly "part:shadcn:stack": "ShadcnStack"
  readonly "part:shadcn:breadcrumb": "ShadcnBreadcrumb"
  readonly "part:shadcn:tianshu-preset-cards": "TianshuPresetCardsPart"
  readonly "part:shadcn:tianshu-page-head": "TianshuPageHeadPart"
  readonly "part:shadcn:sheet": "ShadcnSheet"
  readonly "part:shadcn:tianshu-table-skeleton": "TianshuTableSkeletonPart"
  readonly "part:shadcn:tianshu-delivery-pipeline": "TianshuDeliveryPipelinePart"
  readonly "part:shadcn:table-row": "ShadcnTableRow"
  readonly "part:shadcn:tianshu-alert": "TianshuAlertPart"
  readonly "part:shadcn:cell-select": "ShadcnCellSelect"
  readonly "part:shadcn:badge": "ShadcnBadge"
  readonly "part:shadcn:tianshu-app-shell": "TianshuAppShellPart"
  readonly "part:graphics:dot-grid": "GraphicsDotGrid"
  readonly "part:graphics:trail": "GraphicsTrail"
  readonly "part:graphics:three-scene": "GraphicsThreeScene"
  readonly "part:graphics:pulse": "GraphicsPulse"
  readonly "part:graphics:graph-map": "GraphicsGraphMap"
  readonly "part:graphics:grain": "GraphicsGrain"
  readonly "part:graphics:gradient-field": "GraphicsGradientField"
  readonly "part:graphics:radial-map": "GraphicsRadialMap"
  readonly "part:graphics:shader": "GraphicsShader"
  readonly "part:graphics:sheen": "GraphicsSheen"
  readonly "part:graphics:pivot-glow": "GraphicsPivotGlow"
  readonly "part:graphics:star-field": "GraphicsStarField"
  readonly "part:graphics:scene": "GraphicsScene"
  readonly "part:layout:splitter": "LayoutSplitter"
  readonly "part:layout:region": "LayoutRegion"
  readonly "part:layout:shell-grid": "SHELL_GRID_REGIONS" | "LayoutShellGrid"
  readonly "part:router:outlet": "RouterOutlet"
  readonly "part:router:link": "RouterLink"
  readonly "part:studio:library-browser": "WorkbenchLibraryBrowser"
  readonly "part:studio:audit-table": "WorkbenchAuditTable"
  readonly "part:studio:code-block": "StudioCodeBlock"
  readonly "part:studio:status-badge": "StudioStatusBadge"
  readonly "part:studio:member-list": "WorkbenchMemberList"
  readonly "part:studio:canvas": "StudioCanvas"
  readonly "part:studio:outline": "StudioOutline"
  readonly "part:studio:command-bar": "WorkbenchCommandBar"
  readonly "part:studio:release-pipeline": "WorkbenchReleasePipeline"
}

export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]

export type IProjectEffectContextMap = {
  readonly "console-action": { readonly detail: IProjectModel_console_action_input; readonly stores: { readonly "session": IStoreHandle<IProjectStoreState_session>; readonly "forms": IStoreHandle<IProjectStoreState_forms> }; readonly resources: { readonly "catalog": IProjectResourceMap["catalog"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "auth-action": { readonly detail: IProjectModel_auth_action_input; readonly stores: { readonly "session": IStoreHandle<IProjectStoreState_session>; readonly "forms": IStoreHandle<IProjectStoreState_forms> }; readonly resources: { readonly "catalog": IProjectResourceMap["catalog"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
}

export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> = IProjectEffectContextMap[Id]

export type IProjectDeriveDepsMap = {
  readonly "session-summary": { readonly "session": IProjectStoreState_session }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
