// GENERATED project types for migaia/part-console. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId = "forms" | "session"
export type IProjectDeriveId = "session-summary"
export type IProjectResourceId = "catalog"
export type IProjectEffectId = "console-action" | "auth-action"
export type IProjectPartId = "console-builds-view" | "console-auth-form" | "status-pill" | "console-assets-view" | "console-history-view" | "console-not-found" | "console-project-map" | "console-data-view" | "console-profile-view" | "console-tenant-home" | "console-tenant-settings-view" | "console-shell" | "console-presets-view" | "console-workspace-view" | "console-materials-view" | "console-members-view" | "console-audit-view" | "shadcn:tabs" | "shadcn:kbd" | "shadcn:live-region" | "shadcn:drawer" | "shadcn:pagination" | "shadcn:tooltip" | "shadcn:input-otp" | "shadcn:section" | "shadcn:calendar" | "shadcn:card" | "shadcn:navigation-menu" | "shadcn:cell-input" | "shadcn:empty" | "shadcn:menubar" | "shadcn:progress" | "shadcn:alert-dialog" | "shadcn:input" | "shadcn:alert" | "shadcn:accordion" | "shadcn:skeleton" | "shadcn:separator" | "shadcn:toast" | "shadcn:hover-card" | "shadcn:checkbox" | "shadcn:table-header" | "shadcn:label" | "shadcn:dropdown-menu" | "shadcn:slider" | "shadcn:spinner" | "shadcn:carousel" | "shadcn:table-body" | "shadcn:toggle-group" | "shadcn:context-menu" | "shadcn:toggle" | "shadcn:dialog" | "shadcn:popover" | "shadcn:textarea" | "shadcn:button" | "shadcn:scroll-area" | "shadcn:table" | "shadcn:collapsible" | "shadcn:table-head" | "shadcn:table-cell" | "shadcn:avatar" | "shadcn:aspect-ratio" | "shadcn:switch" | "shadcn:cell-number" | "shadcn:resizable" | "shadcn:cell-date" | "shadcn:field-error" | "shadcn:command" | "shadcn:radio-group" | "shadcn:text" | "shadcn:select" | "shadcn:stack" | "shadcn:breadcrumb" | "shadcn:sheet" | "shadcn:table-row" | "shadcn:cell-select" | "shadcn:badge" | "layout:splitter" | "layout:region" | "layout:shell-grid" | "router:outlet" | "router:link" | "studio:library-browser" | "studio:audit-table" | "studio:code-block" | "studio:status-badge" | "studio:member-list" | "studio:canvas" | "studio:outline" | "studio:command-bar" | "studio:release-pipeline"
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
  readonly "helper:project-tabs": "ConsoleProjectTabs"
  readonly "helper:format": "bcp47Locale" | "formatDateTime" | "formatNumber" | "formatBytes"
  readonly "helper:preferences": "ConsoleThemeMode" | "ConsoleLocale" | "systemPrefersDark" | "resolveEffectiveTheme" | "applyThemeMode" | "readThemePreference" | "saveThemePreference" | "readLocalePreference" | "saveLocalePreference" | "saveLastTenant" | "readLastTenant" | "navigateTo"
  readonly "messages:console": "consoleMessages" | "tConsole"
  readonly "theme:tianshu": never
  readonly "part:console-builds-view": "ConsoleBuildsView"
  readonly "part:console-auth-form": "ConsoleAuthForm"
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
