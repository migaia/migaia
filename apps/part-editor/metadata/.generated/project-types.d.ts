// GENERATED project types for platform/studio. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId = "project" | "draft" | "presets" | "ui"
export type IProjectDeriveId = "data-view" | "selection" | "selection-extras" | "palette" | "code-view" | "presets-view" | "graph-view" | "toolbar-view"
export type IProjectResourceId = "dev-server"
export type IProjectEffectId = "remove-node" | "select-node" | "hover-node" | "set-theme" | "set-graph-query" | "save-preset" | "switch-target" | "redo" | "undo" | "patch-node" | "set-locale" | "graph-map-action" | "load-studio" | "insert-node" | "record-paint" | "structure-op" | "save-store" | "open-source" | "save-unit-config" | "load-presets" | "reload-frame" | "move-free-node"
export type IProjectPartId = "studio:sidebar" | "studio:asset-picker" | "studio:preset-block-form" | "studio:structure-toolbar" | "studio:code-block" | "studio:theme-token-editor" | "studio:palette-group" | "studio:shell" | "studio:prop-field-row" | "studio:event-step-row" | "studio:layer-extras-section" | "studio:toolbar" | "studio:status-badge" | "studio:boundary-section" | "studio:layer-kv-row" | "studio:canvas" | "studio:event-chain-row" | "studio:store-card" | "studio:outline" | "studio:column-header" | "studio:palette-item" | "studio:preset-preview" | "studio:template-banner" | "studio:column-cell-config" | "studio:source-row" | "studio:unit-config-panel" | "studio:agent-map-panel" | "studio:derive-row" | "studio:free-box-row" | "studio:column-row" | "shadcn:tabs" | "shadcn:kbd" | "shadcn:live-region" | "shadcn:drawer" | "shadcn:pagination" | "shadcn:tooltip" | "shadcn:input-otp" | "shadcn:section" | "shadcn:calendar" | "shadcn:card" | "shadcn:navigation-menu" | "shadcn:cell-input" | "shadcn:empty" | "shadcn:menubar" | "shadcn:progress" | "shadcn:alert-dialog" | "shadcn:input" | "shadcn:alert" | "shadcn:accordion" | "shadcn:skeleton" | "shadcn:separator" | "shadcn:toast" | "shadcn:hover-card" | "shadcn:checkbox" | "shadcn:table-header" | "shadcn:label" | "shadcn:dropdown-menu" | "shadcn:slider" | "shadcn:spinner" | "shadcn:carousel" | "shadcn:table-body" | "shadcn:toggle-group" | "shadcn:context-menu" | "shadcn:toggle" | "shadcn:dialog" | "shadcn:popover" | "shadcn:textarea" | "shadcn:button" | "shadcn:scroll-area" | "shadcn:table" | "shadcn:collapsible" | "shadcn:table-head" | "shadcn:table-cell" | "shadcn:avatar" | "shadcn:aspect-ratio" | "shadcn:switch" | "shadcn:cell-number" | "shadcn:resizable" | "shadcn:cell-date" | "shadcn:field-error" | "shadcn:command" | "shadcn:radio-group" | "shadcn:text" | "shadcn:select" | "shadcn:stack" | "shadcn:breadcrumb" | "shadcn:sheet" | "shadcn:table-row" | "shadcn:cell-select" | "shadcn:badge" | "router:outlet" | "router:link" | "graphics:three-scene" | "graphics:graph-map" | "graphics:shader" | "graphics:scene"
export type IProjectContextId = never

export type IProjectModel_studio_action = {
  readonly "id"?: string
  readonly "op"?: string
  readonly "name"?: string
  readonly "address"?: string
  readonly "project"?: string
  readonly "command"?: string
  readonly "config"?: Readonly<Record<string, unknown>>
  readonly "payload"?: Readonly<Record<string, unknown>>
  readonly "spec"?: Readonly<Record<string, unknown>>
  readonly "create"?: boolean
  readonly "previewOnly"?: boolean
}
export type IProjectModel_studio_project = {
  readonly "project"?: string
  readonly "pageId"?: string
  readonly "nodeId"?: string
  readonly "relPath"?: string
  readonly "page"?: Readonly<Record<string, unknown>>
  readonly "immediate"?: boolean
}
export type IProjectModel_studio_result = {
  readonly "ok"?: boolean
  readonly "error"?: string
  readonly "lastWriteMs"?: number
}
export type IProjectModel_studio_void = {
  readonly "ok"?: boolean
}

export type IProjectStoreState_project = Record<string, unknown>
export type IProjectStoreState_draft = Record<string, unknown>
export type IProjectStoreState_presets = Record<string, unknown>
export type IProjectStoreState_ui = Record<string, unknown>

export type IProjectStoreStateMap = {
  readonly "project": IProjectStoreState_project
  readonly "draft": IProjectStoreState_draft
  readonly "presets": IProjectStoreState_presets
  readonly "ui": IProjectStoreState_ui
}

export type IProjectResourceMap = {
  readonly "dev-server": { readonly "listProjects": (args?: IProjectModel_studio_void) => Promise<IProjectModel_studio_project>; readonly "getState": (args?: IProjectModel_studio_project) => Promise<IProjectModel_studio_result>; readonly "writePage": (args?: IProjectModel_studio_project) => Promise<IProjectModel_studio_result>; readonly "writeStore": (args?: IProjectModel_studio_action) => Promise<IProjectModel_studio_result>; readonly "getNodeCode": (args?: IProjectModel_studio_project) => Promise<IProjectModel_studio_result>; readonly "openSource": (args?: IProjectModel_studio_project) => Promise<IProjectModel_studio_result>; readonly "runEditCommand": (args?: IProjectModel_studio_action) => Promise<IProjectModel_studio_result>; readonly "listPresets": (args?: IProjectModel_studio_void) => Promise<IProjectModel_studio_result>; readonly "getPreset": (args?: IProjectModel_studio_action) => Promise<IProjectModel_studio_result>; readonly "savePreset": (args?: IProjectModel_studio_action) => Promise<IProjectModel_studio_result> }
}

export type IProjectUnitExports = {
  readonly "store:project": "initial"
  readonly "store:draft": "initial"
  readonly "store:presets": "initial"
  readonly "store:ui": "initial"
  readonly "derive:data-view": "computeDataView"
  readonly "derive:selection": "computeSelection"
  readonly "derive:selection-extras": "computeSelectionExtras"
  readonly "derive:palette": "computePalette"
  readonly "derive:code-view": "computeCodeView"
  readonly "derive:presets-view": "computePresetsView"
  readonly "derive:graph-view": "computeGraphView"
  readonly "derive:toolbar-view": "computeToolbarView"
  readonly "resource:dev-server": "listProjects" | "getState" | "writePage" | "writeStore" | "getNodeCode" | "openSource" | "runEditCommand" | "listPresets" | "getPreset" | "savePreset"
  readonly "effect:remove-node": "removeNode"
  readonly "effect:select-node": "selectNode"
  readonly "effect:hover-node": "hoverNode"
  readonly "effect:set-theme": "resolveThemeMode" | "applyThemeToDocument" | "setTheme"
  readonly "effect:set-graph-query": "setGraphQuery"
  readonly "effect:save-preset": "savePreset"
  readonly "effect:switch-target": "switchTarget"
  readonly "effect:redo": "redoDraft"
  readonly "effect:undo": "undoDraft"
  readonly "effect:patch-node": "patchNode"
  readonly "effect:set-locale": "setLocale"
  readonly "effect:graph-map-action": "handleGraphMapAction"
  readonly "effect:load-studio": "loadStudio"
  readonly "effect:insert-node": "insertNode"
  readonly "effect:record-paint": "recordPaint"
  readonly "effect:structure-op": "structureOp"
  readonly "effect:save-store": "saveStore"
  readonly "effect:open-source": "openSource"
  readonly "effect:save-unit-config": "saveUnitConfig"
  readonly "effect:load-presets": "loadPresets"
  readonly "effect:reload-frame": "reloadFrame"
  readonly "effect:move-free-node": "moveFreeNode"
  readonly "model:studio-action": never
  readonly "model:studio-project": never
  readonly "model:studio-result": never
  readonly "model:studio-void": never
  readonly "hook:canvas-overlay": "useCanvasOverlay"
  readonly "hook:live-tick": "useLiveTick"
  readonly "helper:draft-ops": "applyNodePatch" | "applyInsertNode" | "applyRemoveNode" | "applyMoveFreeNode" | "normalizeChain" | "addChainModifier" | "removeChainModifier" | "updateChainModifierMs" | "appendChainStep" | "replaceChainStep" | "removeChainStep" | "normalizeBoundary" | "formatResetOnEntry" | "formatResetOn" | "parseResetOnToken" | "parseResetOn"
  readonly "helper:preset-ops": "PRESET_BLOCK_KEYS" | "PRESET_BLOCK_META" | "DEFAULT_ECOMMERCE_PRESET" | "renderPresetFilesClient"
  readonly "helper:canvas-geometry": "findNodeElement" | "measureHostRect" | "measureNodeRect" | "hitTestNode" | "nearestContainer" | "snapWithGuides" | "HighlightTracker"
  readonly "helper:structure-ops": "safeParseJson" | "applyNodeExtrasPatch" | "getSiblingBounds" | "applyMoveNode" | "applyCopyNode" | "applyWrapFragment" | "applyBatchNodes"
  readonly "helper:tree": "GRID" | "BASELINE" | "GUIDE_SNAP" | "STYLE_PROPS" | "ARIA_KEYS" | "COLUMN_FORMATS" | "FREE_AXES" | "buildPartLookup" | "lookupPart" | "clone" | "snap" | "chainOf" | "isBinding" | "isItemBinding" | "isEventRef" | "bindingText" | "locate" | "collectIds" | "freshId" | "countNodes" | "collectContextsInScope" | "liveRow" | "inferColumns"
  readonly "messages:studio": "studioMessages"
  readonly "part:studio:sidebar": "StudioSidebar"
  readonly "part:studio:asset-picker": "AssetPicker"
  readonly "part:studio:preset-block-form": "StudioPresetBlockForm"
  readonly "part:studio:structure-toolbar": "StudioStructureToolbar"
  readonly "part:studio:code-block": "StudioCodeBlock"
  readonly "part:studio:theme-token-editor": "ThemeTokenEditor"
  readonly "part:studio:palette-group": "StudioPaletteGroup"
  readonly "part:studio:shell": "StudioShell"
  readonly "part:studio:prop-field-row": "StudioPropFieldRow"
  readonly "part:studio:event-step-row": "StudioEventStepRow"
  readonly "part:studio:layer-extras-section": "StudioLayerExtrasSection"
  readonly "part:studio:toolbar": "StudioToolbar"
  readonly "part:studio:status-badge": "StudioStatusBadge"
  readonly "part:studio:boundary-section": "StudioBoundarySection"
  readonly "part:studio:layer-kv-row": "StudioLayerKvRow"
  readonly "part:studio:canvas": "StudioCanvas"
  readonly "part:studio:event-chain-row": "StudioEventChainRow"
  readonly "part:studio:store-card": "StudioStoreCard"
  readonly "part:studio:outline": "StudioOutline"
  readonly "part:studio:column-header": "StudioColumnHeader"
  readonly "part:studio:palette-item": "StudioPaletteItem"
  readonly "part:studio:preset-preview": "StudioPresetPreview"
  readonly "part:studio:template-banner": "StudioTemplateBanner"
  readonly "part:studio:column-cell-config": "StudioColumnCellConfig"
  readonly "part:studio:source-row": "StudioSourceRow"
  readonly "part:studio:unit-config-panel": "StudioUnitConfigPanel"
  readonly "part:studio:agent-map-panel": "AgentMapPanel"
  readonly "part:studio:derive-row": "StudioDeriveRow"
  readonly "part:studio:free-box-row": "StudioFreeBoxRow"
  readonly "part:studio:column-row": "StudioColumnRow"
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
  readonly "part:router:outlet": "RouterOutlet"
  readonly "part:router:link": "RouterLink"
  readonly "part:graphics:three-scene": "GraphicsThreeScene"
  readonly "part:graphics:graph-map": "GraphicsGraphMap"
  readonly "part:graphics:shader": "GraphicsShader"
  readonly "part:graphics:scene": "GraphicsScene"
}

export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]

export type IProjectEffectContextMap = {
  readonly "remove-node": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "select-node": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "hover-node": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "set-theme": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "set-graph-query": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "save-preset": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "presets": IStoreHandle<IProjectStoreState_presets> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "switch-target": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "redo": { readonly detail: IProjectModel_studio_void; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "undo": { readonly detail: IProjectModel_studio_void; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "patch-node": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "set-locale": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "graph-map-action": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "load-studio": { readonly detail: IProjectModel_studio_void; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "insert-node": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "record-paint": { readonly detail: IProjectModel_studio_void; readonly stores: { readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "structure-op": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "save-store": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "project": IStoreHandle<IProjectStoreState_project> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "open-source": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "project": IStoreHandle<IProjectStoreState_project> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "save-unit-config": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "project": IStoreHandle<IProjectStoreState_project> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "load-presets": { readonly detail: IProjectModel_studio_void; readonly stores: { readonly "presets": IStoreHandle<IProjectStoreState_presets> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "reload-frame": { readonly detail: IProjectModel_studio_void; readonly stores: { readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: {  }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
  readonly "move-free-node": { readonly detail: IProjectModel_studio_action; readonly stores: { readonly "draft": IStoreHandle<IProjectStoreState_draft>; readonly "project": IStoreHandle<IProjectStoreState_project>; readonly "ui": IStoreHandle<IProjectStoreState_ui> }; readonly resources: { readonly "dev-server": IProjectResourceMap["dev-server"] }; readonly features?: {  }; readonly raise: IErrorRaiser<string>; readonly signal?: AbortSignal }
}

export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> = IProjectEffectContextMap[Id]

export type IProjectDeriveDepsMap = {
  readonly "data-view": { readonly "project": IProjectStoreState_project }
  readonly "selection": { readonly "draft": IProjectStoreState_draft; readonly "project": IProjectStoreState_project }
  readonly "selection-extras": { readonly "draft": IProjectStoreState_draft; readonly "project": IProjectStoreState_project }
  readonly "palette": { readonly "project": IProjectStoreState_project }
  readonly "code-view": { readonly "project": IProjectStoreState_project }
  readonly "presets-view": { readonly "presets": IProjectStoreState_presets }
  readonly "graph-view": { readonly "project": IProjectStoreState_project; readonly "draft": IProjectStoreState_draft; readonly "ui": IProjectStoreState_ui }
  readonly "toolbar-view": { readonly "draft": IProjectStoreState_draft; readonly "project": IProjectStoreState_project; readonly "ui": IProjectStoreState_ui }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
