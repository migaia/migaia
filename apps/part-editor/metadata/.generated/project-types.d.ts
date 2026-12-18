// GENERATED project types for platform/studio. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId =
  | 'project'
  | 'draft'
  | 'fragment'
  | 'designer'
  | 'behaviour'
  | 'palette'
  | 'ui'
export type IProjectDeriveId =
  | 'layout-params-view'
  | 'canvas-view'
  | 'data-view'
  | 'layer-extras-view'
  | 'page-settings-view'
  | 'boundary-view'
  | 'theme-token-view'
  | 'column-view'
  | 'designer-view'
  | 'palette-view'
  | 'selection'
  | 'selection-depth'
  | 'prop-field-view'
  | 'agent-map-view'
  | 'asset-view'
  | 'unit-config-view'
  | 'fragment-param-view'
  | 'fragment-save-view'
  | 'messages-view'
  | 'outline-view'
  | 'binding-picker-view'
  | 'toast-view'
  | 'surface-view'
  | 'palette'
  | 'data-builder-view'
  | 'project-http-view'
  | 'event-chains-view'
  | 'request-form-view'
  | 'editor-bar-view'
  | 'code-view'
  | 'project-router-view'
  | 'integrations-view'
  | 'fragments-view'
  | 'unit-form-view'
  | 'behaviour-view'
  | 'state-view'
  | 'unit-draft-view'
  | 'graph-view'
  | 'layout-editor-view'
  | 'toolbar-view'
  | 'dataset-view'
export type IProjectResourceId = 'dev-server'
export type IProjectEffectId =
  | 'apply-i18n-text'
  | 'remove-node'
  | 'graph-point-agent'
  | 'sync-remote'
  | 'integrations-action'
  | 'graph-agent-event'
  | 'undo-change'
  | 'select-node'
  | 'hover-node'
  | 'set-theme'
  | 'binding-picker'
  | 'open-fragment-editor'
  | 'create-unit'
  | 'graph-clear-focus'
  | 'set-graph-query'
  | 'switch-router'
  | 'add-event'
  | 'apply-page-settings'
  | 'graph-toggle-kind'
  | 'unit-form-edit'
  | 'designer-select'
  | 'unit-draft-change'
  | 'switch-target'
  | 'designer-field'
  | 'redo'
  | 'graph-open-editor'
  | 'undo'
  | 'patch-node'
  | 'open-layout-designer'
  | 'graph-copy-address'
  | 'set-locale'
  | 'save-behaviour-code'
  | 'sign-out'
  | 'save-resource-request'
  | 'load-studio'
  | 'toggle-add-page'
  | 'set-theme-token'
  | 'fragment-param-draft'
  | 'pull-agent-activity'
  | 'apply-layout'
  | 'insert-node'
  | 'designer-close'
  | 'switch-http'
  | 'record-paint'
  | 'publish-build'
  | 'graph-depth-change'
  | 'structure-op'
  | 'designer-write'
  | 'edit-add-page'
  | 'toggle-palette-parent'
  | 'set-fragment-param'
  | 'report-viewing'
  | 'save-store'
  | 'pull-changes'
  | 'data-generate'
  | 'apply-state'
  | 'toggle-step-more'
  | 'designer-save'
  | 'switch-page'
  | 'set-fragment-params'
  | 'open-source'
  | 'designer-apply'
  | 'save-unit-config'
  | 'record-palette-drag'
  | 'graph-select'
  | 'message-edit'
  | 'reload-frame'
  | 'edit-extras'
  | 'open-behaviour-code'
  | 'set-select-mode'
  | 'create-page'
  | 'toggle-palette-favourite'
  | 'move-free-node'
export type IProjectPartId =
  | 'shadcn:command-empty'
  | 'shadcn:calendar-heading'
  | 'shadcn:carousel-next'
  | 'shadcn:select-trigger'
  | 'shadcn:tabs'
  | 'shadcn:kbd'
  | 'shadcn:section-badge'
  | 'shadcn:live-region'
  | 'shadcn:card-title'
  | 'shadcn:alert-dialog-description'
  | 'shadcn:breadcrumb-separator'
  | 'shadcn:pagination'
  | 'shadcn:radio-card'
  | 'shadcn:calendar-previous'
  | 'shadcn:collapsible-content'
  | 'shadcn:tooltip'
  | 'shadcn:card-header'
  | 'shadcn:input-otp'
  | 'shadcn:swatch'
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
  | 'shadcn:cell-input'
  | 'shadcn:empty'
  | 'shadcn:menubar'
  | 'shadcn:progress'
  | 'shadcn:alert-dialog-content'
  | 'shadcn:sheet-content'
  | 'shadcn:alert-dialog'
  | 'shadcn:dropdown-menu-trigger'
  | 'shadcn:nav-item'
  | 'shadcn:nav-toggle'
  | 'shadcn:section-header'
  | 'shadcn:input'
  | 'shadcn:breadcrumb-link'
  | 'shadcn:pagination-next'
  | 'shadcn:calendar-next'
  | 'shadcn:alert'
  | 'shadcn:dropdown-menu-item'
  | 'shadcn:accordion'
  | 'shadcn:skeleton'
  | 'shadcn:select-content'
  | 'shadcn:segmented'
  | 'shadcn:separator'
  | 'shadcn:heading'
  | 'shadcn:input-otp-separator'
  | 'shadcn:toast'
  | 'shadcn:collapsible-trigger'
  | 'shadcn:stepper-step'
  | 'shadcn:dialog-header'
  | 'shadcn:segment'
  | 'shadcn:hover-card'
  | 'shadcn:carousel-dot'
  | 'shadcn:checkbox'
  | 'shadcn:mark'
  | 'shadcn:table-header'
  | 'shadcn:label'
  | 'shadcn:alert-dialog-title'
  | 'shadcn:dropdown-menu'
  | 'shadcn:accordion-trigger'
  | 'shadcn:slider'
  | 'shadcn:hover-card-trigger'
  | 'shadcn:stepper'
  | 'shadcn:command-input'
  | 'shadcn:alert-title'
  | 'shadcn:alert-dialog-close'
  | 'shadcn:spinner'
  | 'shadcn:carousel-content'
  | 'shadcn:radio-group-item'
  | 'shadcn:carousel-previous'
  | 'shadcn:dropdown-menu-content'
  | 'shadcn:carousel'
  | 'shadcn:alert-dialog-trigger'
  | 'shadcn:alert-dialog-cancel'
  | 'shadcn:breadcrumb-item'
  | 'shadcn:table-body'
  | 'shadcn:toggle-group'
  | 'shadcn:context-menu'
  | 'shadcn:dialog-title'
  | 'shadcn:popover-content'
  | 'shadcn:toggle'
  | 'shadcn:dialog'
  | 'shadcn:popover'
  | 'shadcn:toast-close'
  | 'shadcn:cell-select-option'
  | 'shadcn:accordion-item'
  | 'shadcn:textarea'
  | 'shadcn:dialog-close'
  | 'shadcn:button'
  | 'shadcn:tabs-list'
  | 'shadcn:stepper-list'
  | 'shadcn:dialog-content'
  | 'shadcn:toast-title'
  | 'shadcn:scroll-area'
  | 'shadcn:table'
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
  | 'shadcn:stepper-panel'
  | 'shadcn:alert-description'
  | 'shadcn:cell-number'
  | 'shadcn:dropdown-menu-shortcut'
  | 'shadcn:tooltip-trigger'
  | 'shadcn:dialog-description'
  | 'shadcn:command-item'
  | 'shadcn:resizable'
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
  | 'shadcn:icon'
  | 'shadcn:resizable-panel'
  | 'shadcn:toast-description'
  | 'shadcn:dialog-trigger'
  | 'shadcn:input-otp-slot'
  | 'shadcn:drawer-content'
  | 'shadcn:select-item'
  | 'shadcn:resizable-handle'
  | 'shadcn:alert-dialog-action'
  | 'shadcn:table-row'
  | 'shadcn:card-content'
  | 'shadcn:calendar-day'
  | 'shadcn:pagination-ellipsis'
  | 'shadcn:link-button'
  | 'shadcn:card-description'
  | 'shadcn:tooltip-content'
  | 'shadcn:cell-select'
  | 'shadcn:toggle-group-item'
  | 'shadcn:tabs-content'
  | 'shadcn:badge'
  | 'studio:code-editor'
  | 'studio:code-block'
  | 'studio:shell'
  | 'studio:agent-map-bridge'
  | 'studio:toolbar'
  | 'studio:layer-kv-row'
  | 'studio:canvas'
  | 'studio:drag-source'
  | 'studio:part-preview'
  | 'studio:layout-board'
  | 'studio:drop-target'
  | 'studio:template-banner'
  | 'studio:source-row'
  | 'studio:remote-watch'
  | 'router:outlet'
  | 'router:link'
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
export type IProjectContextId = never

export type IProjectModel_studio_action = {
  readonly id?: string
  readonly kind?: string
  readonly op?: string
  readonly name?: string
  readonly address?: string
  readonly project?: string
  readonly command?: string
  readonly config?: Readonly<Record<string, unknown>>
  readonly payload?: Readonly<Record<string, unknown>>
  readonly spec?: Readonly<Record<string, unknown>>
  readonly create?: boolean
  readonly previewOnly?: boolean
}
export type IProjectModel_studio_project = {
  readonly project?: string
  readonly pageId?: string
  readonly nodeId?: string
  readonly relPath?: string
  readonly page?: Readonly<Record<string, unknown>>
  readonly immediate?: boolean
  readonly after?: number
  readonly rev?: number
  readonly selected?: readonly unknown[]
}
export type IProjectModel_studio_result = {
  readonly ok?: boolean
  readonly error?: string
  readonly lastWriteMs?: number
}
export type IProjectModel_studio_void = {
  readonly ok?: boolean
}

export type IProjectStoreState_project = Record<string, unknown>
export type IProjectStoreState_draft = Record<string, unknown>
export type IProjectStoreState_fragment = Record<string, unknown>
export type IProjectStoreState_designer = {
  readonly open: boolean
  readonly layoutId: string
  readonly nameZh: string
  readonly nameEn: string
  readonly returnPageId: string
  readonly fields: Record<string, unknown>
  readonly removal: unknown
}
export type IProjectStoreState_behaviour = { readonly open: boolean }
export type IProjectStoreState_palette = {
  readonly favourites: readonly unknown[]
  readonly recent: readonly unknown[]
}
export type IProjectStoreState_ui = Record<string, unknown>

export type IProjectStoreStateMap = {
  readonly project: IProjectStoreState_project
  readonly draft: IProjectStoreState_draft
  readonly fragment: IProjectStoreState_fragment
  readonly designer: IProjectStoreState_designer
  readonly behaviour: IProjectStoreState_behaviour
  readonly palette: IProjectStoreState_palette
  readonly ui: IProjectStoreState_ui
}

export type IProjectResourceMap = {
  readonly 'dev-server': {
    readonly listProjects: (
      args?: IProjectModel_studio_void
    ) => Promise<IProjectModel_studio_project>
    readonly getState: (args?: IProjectModel_studio_project) => Promise<IProjectModel_studio_result>
    readonly remoteRevision: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly isWriting: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly adoptedRevision: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly adoptRevision: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_void>
    readonly agentActivity: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly pointAgent: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
    readonly reportViewing: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly listChanges: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly undoChange: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly writePage: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly writeStore: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
    readonly getNodeCode: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly openSource: (
      args?: IProjectModel_studio_project
    ) => Promise<IProjectModel_studio_result>
    readonly getUnitSource: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
    readonly runEditCommand: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
    readonly createPage: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
    readonly deletePage: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
    readonly createUnit: (
      args?: IProjectModel_studio_action
    ) => Promise<IProjectModel_studio_result>
  }
}

export type IProjectUnitExports = {
  readonly 'store:project': 'initial'
  readonly 'store:draft': 'initial'
  readonly 'store:fragment': 'initial'
  readonly 'store:designer': 'initial'
  readonly 'store:behaviour': 'initial'
  readonly 'store:palette': 'initial'
  readonly 'store:ui': 'initial'
  readonly 'derive:layout-params-view': 'computeLayoutParamsView'
  readonly 'derive:canvas-view': 'computeCanvasView'
  readonly 'derive:data-view': 'computeDataView'
  readonly 'derive:layer-extras-view': 'computeLayerExtrasView'
  readonly 'derive:page-settings-view': 'computePageSettingsView'
  readonly 'derive:boundary-view': 'computeBoundaryView'
  readonly 'derive:theme-token-view': 'computeThemeTokenView'
  readonly 'derive:column-view': 'computeColumnView'
  readonly 'derive:designer-view': 'computeDesignerView'
  readonly 'derive:palette-view': 'computePaletteView'
  readonly 'derive:selection': 'computeSelection'
  readonly 'derive:selection-depth': 'computeSelectionDepth'
  readonly 'derive:prop-field-view': 'computePropFieldView'
  readonly 'derive:agent-map-view': 'computeAgentMapView'
  readonly 'derive:asset-view': 'computeAssetView'
  readonly 'derive:unit-config-view': 'computeUnitConfigView'
  readonly 'derive:fragment-param-view': 'computeFragmentParamView'
  readonly 'derive:fragment-save-view': 'computeFragmentSaveView'
  readonly 'derive:messages-view': 'computeMessagesView'
  readonly 'derive:outline-view': 'computeOutlineView'
  readonly 'derive:binding-picker-view': 'computeBindingPickerView'
  readonly 'derive:toast-view': 'computeToastView'
  readonly 'derive:surface-view': 'computeSurfaceView'
  readonly 'derive:palette': 'computePalette'
  readonly 'derive:data-builder-view': 'computeDataBuilderView'
  readonly 'derive:project-http-view': 'computeProjectHttpView'
  readonly 'derive:event-chains-view': 'computeEventChainsView'
  readonly 'derive:request-form-view': 'computeRequestFormView'
  readonly 'derive:editor-bar-view': 'computeEditorBarView'
  readonly 'derive:code-view': 'computeCodeView'
  readonly 'derive:project-router-view': 'computeProjectRouterView'
  readonly 'derive:integrations-view': 'computeIntegrationsView'
  readonly 'derive:fragments-view': 'computeFragmentsView'
  readonly 'derive:unit-form-view': 'computeUnitFormView'
  readonly 'derive:behaviour-view': 'computeBehaviourView'
  readonly 'derive:state-view': 'computeStateView'
  readonly 'derive:unit-draft-view': 'computeUnitDraftView'
  readonly 'derive:graph-view': 'computeGraphView'
  readonly 'derive:layout-editor-view': 'computeLayoutEditorView'
  readonly 'derive:toolbar-view': 'computeToolbarView'
  readonly 'derive:dataset-view': 'computeDatasetView'
  readonly 'resource:dev-server':
    | 'listProjects'
    | 'getState'
    | 'adoptedRevision'
    | 'adoptRevision'
    | 'remoteRevision'
    | 'agentActivity'
    | 'listChanges'
    | 'undoChange'
    | 'reportViewing'
    | 'pointAgent'
    | 'isWriting'
    | 'writePage'
    | 'writeStore'
    | 'getNodeCode'
    | 'getUnitSource'
    | 'openSource'
    | 'runEditCommand'
    | 'createPage'
    | 'deletePage'
    | 'createUnit'
  readonly 'effect:apply-i18n-text': 'executeI18nTextCommit' | 'applyI18nText'
  readonly 'effect:remove-node': 'removeNode'
  readonly 'effect:graph-point-agent': 'graphPointAgent'
  readonly 'effect:sync-remote': 'syncRemote'
  readonly 'effect:integrations-action': 'toggleProjectIntegration'
  readonly 'effect:graph-agent-event': 'graphAgentEvent'
  readonly 'effect:undo-change': 'undoChange'
  readonly 'effect:select-node': 'selectNode'
  readonly 'effect:hover-node': 'hoverNode'
  readonly 'effect:set-theme': 'resolveThemeMode' | 'applyThemeToDocument' | 'setTheme'
  readonly 'effect:binding-picker': 'bindingPicker'
  readonly 'effect:open-fragment-editor': 'openFragmentEditor'
  readonly 'effect:create-unit': 'createUnit'
  readonly 'effect:graph-clear-focus': 'graphClearFocus'
  readonly 'effect:set-graph-query': 'setGraphQuery'
  readonly 'effect:switch-router': 'switchRouter'
  readonly 'effect:add-event': 'addEvent'
  readonly 'effect:apply-page-settings': 'applyPageSettings'
  readonly 'effect:graph-toggle-kind': 'graphToggleKind'
  readonly 'effect:unit-form-edit': 'unitFormEdit'
  readonly 'effect:designer-select': 'designerSelect'
  readonly 'effect:unit-draft-change': 'unitDraftChange'
  readonly 'effect:switch-target': 'switchTarget'
  readonly 'effect:designer-field': 'designerField'
  readonly 'effect:redo': 'redoDraft'
  readonly 'effect:graph-open-editor': 'graphOpenEditor'
  readonly 'effect:undo': 'undoDraft'
  readonly 'effect:patch-node': 'patchNode'
  readonly 'effect:open-layout-designer': 'openLayoutDesigner'
  readonly 'effect:graph-copy-address': 'graphCopyAddress'
  readonly 'effect:set-locale': 'setLocale'
  readonly 'effect:save-behaviour-code': 'saveBehaviourCode'
  readonly 'effect:sign-out': 'signOut'
  readonly 'effect:save-resource-request': 'saveResourceRequest'
  readonly 'effect:load-studio': 'loadStudio'
  readonly 'effect:toggle-add-page': 'toggleAddPage'
  readonly 'effect:set-theme-token': 'setThemeToken'
  readonly 'effect:fragment-param-draft': 'fragmentParamDraft'
  readonly 'effect:pull-agent-activity': 'pullAgentActivity'
  readonly 'effect:apply-layout': 'applyLayout'
  readonly 'effect:insert-node': 'insertNode'
  readonly 'effect:designer-close': 'designerClose'
  readonly 'effect:switch-http': 'switchHttp'
  readonly 'effect:record-paint': 'recordPaint'
  readonly 'effect:publish-build': 'publishBuild'
  readonly 'effect:graph-depth-change': 'graphDepthChange'
  readonly 'effect:structure-op': 'structureOp'
  readonly 'effect:designer-write': 'designerWrite'
  readonly 'effect:edit-add-page': 'editAddPage'
  readonly 'effect:toggle-palette-parent': 'togglePaletteParent'
  readonly 'effect:set-fragment-param': 'setFragmentParam'
  readonly 'effect:report-viewing': 'reportViewing'
  readonly 'effect:save-store': 'saveStore'
  readonly 'effect:pull-changes': 'pullChanges'
  readonly 'effect:data-generate': 'dataGenerate'
  readonly 'effect:apply-state': 'applyState'
  readonly 'effect:toggle-step-more': 'toggleStepMore'
  readonly 'effect:designer-save': 'designerSave'
  readonly 'effect:switch-page': 'switchPage'
  readonly 'effect:set-fragment-params': 'setFragmentParams'
  readonly 'effect:open-source': 'openSource'
  readonly 'effect:designer-apply': 'designerApply'
  readonly 'effect:save-unit-config': 'saveUnitConfig'
  readonly 'effect:record-palette-drag': 'recordPaletteDrag'
  readonly 'effect:graph-select': 'graphSelect'
  readonly 'effect:message-edit': 'messageEdit'
  readonly 'effect:reload-frame': 'reloadFrame'
  readonly 'effect:edit-extras': 'editExtras'
  readonly 'effect:open-behaviour-code': 'openBehaviourCode'
  readonly 'effect:set-select-mode': 'setSelectMode'
  readonly 'effect:create-page': 'createPage'
  readonly 'effect:toggle-palette-favourite': 'togglePaletteFavourite'
  readonly 'effect:move-free-node': 'moveFreeNode'
  readonly 'model:studio-action': never
  readonly 'model:studio-project': never
  readonly 'model:studio-result': never
  readonly 'model:studio-void': never
  readonly 'hook:canvas-overlay': 'useCanvasOverlay'
  readonly 'hook:live-tick': 'useLiveTick'
  readonly 'helper:key-marks': 'keyMark' | 'keyMarks'
  readonly 'helper:message-catalogs': 'buildMessageCatalogs'
  readonly 'helper:step-edit-ui': 'markDraftCommitted' | 'firstUnitIds' | 'stepEditUi'
  readonly 'helper:canvas-tool-specs': 'TOOLS'
  readonly 'helper:designer-status': 'writingStatus' | 'writtenStatus'
  readonly 'helper:dataset-keys': 'isDatasetKeyAllowed' | 'datasetRows'
  readonly 'helper:extras-when': 'whenExprInvalid' | 'whenValue'
  readonly 'helper:extras-sections': 'extrasSections'
  readonly 'helper:step-fields': 'FLOW_FIELDS' | 'argLabel' | 'stepArgs' | 'stepFields'
  readonly 'helper:step-arg-choices': 'unitsFor' | 'unitLabel' | 'argChoices'
  readonly 'helper:layout-page':
    | 'isLayoutPage'
    | 'isUnsavedLayoutPage'
    | 'layoutIdOfPage'
    | 'layoutUnit'
    | 'layoutDraftPage'
    | 'refreshedPage'
    | 'layoutSlotsEdit'
    | 'holdsOnlySlots'
  readonly 'helper:extras-choices': 'fieldChoices' | 'contextValue'
  readonly 'helper:condition-parse': 'parseCondition'
  readonly 'helper:designer-region-view': 'inspectorView'
  readonly 'helper:step-edit-ops': 'isStepEdit'
  readonly 'helper:nested-entry': 'withStoredEntry'
  readonly 'helper:resource-request':
    | 'REQUEST_NEW'
    | 'requestPicks'
    | 'requestFields'
    | 'requestPayload'
  readonly 'helper:nested-text': 'literalTextValue'
  readonly 'helper:unit-form-flow-refs': 'followStepRefs' | 'removesFlowStart'
  readonly 'helper:pending-page': 'savePendingPage' | 'writeLandedPage'
  readonly 'helper:step-values': 'ARG_NONE' | 'argValue' | 'looseJsonText' | 'keepStepType'
  readonly 'helper:binding-picker': 'pickerGroups'
  readonly 'helper:designer-sources': 'NO_PAGE' | 'layoutList' | 'gapSteps' | 'pageOptions'
  readonly 'helper:bar-segment-specs': 'MODE_SEGMENTS' | 'WIDTH_SEGMENTS'
  readonly 'helper:draft-ops':
    | 'addChainModifier'
    | 'appendChainStep'
    | 'applyInsertNode'
    | 'applyMoveFreeNode'
    | 'applyNodePatch'
    | 'applyRemoveNode'
    | 'formatResetOn'
    | 'formatResetOnEntry'
    | 'normalizeBoundary'
    | 'normalizeChain'
    | 'parseResetOn'
    | 'parseResetOnToken'
    | 'removeChainModifier'
    | 'removeChainStep'
    | 'replaceChainStep'
    | 'updateChainModifierMs'
  readonly 'helper:palette-nesting': 'isNested' | 'pushItemRows' | 'NO_NESTING' | 'nestParts'
  readonly 'helper:refused-text': 'refusedText'
  readonly 'helper:agent-activity': 'showAgentCall'
  readonly 'helper:canvas-frame': 'rulerRows' | 'deviceFrame'
  readonly 'helper:text-target': 'editTarget' | 'textCommitKey'
  readonly 'helper:theme-tokens': 'THEME_TOKEN_DEFAULTS' | 'THEME_TOKEN_LABEL_KEYS'
  readonly 'helper:fragment-param-fields': 'fragmentDraftKey' | 'draftOr' | 'fragmentParamFields'
  readonly 'helper:text-draft': 'draftTextValues' | 'markTextCommitted'
  readonly 'helper:draft-write-order': 'writeTargetOf' | 'draftWriteOrder'
  readonly 'helper:extras-apply':
    | 'ExtrasSection'
    | 'isExtrasApply'
    | 'selectedExtrasPatch'
    | 'withoutSectionDraft'
  readonly 'helper:e4-ops':
    | 'applyBaseLayoutClassName'
    | 'applyResponsiveLayoutPatch'
    | 'extractThemeSpacingTokens'
    | 'readNodeLayoutView'
    | 'resolveDerivedAriaRole'
    | 'resolveI18nField'
    | 'resolveSupportedStates'
    | 'ILayoutPatch'
    | 'ILayoutView'
    | 'ISpacingTokenOption'
    | 'updateNodeById'
    | 'appendHistoryStep'
  readonly 'helper:outline-rows': 'declaredSlots' | 'outlineEntries'
  readonly 'helper:message-table': 'MESSAGE_KEY_PATTERN' | 'messageRows' | 'filterMessageRows'
  readonly 'helper:graph-relations': 'mapInspectorRelations' | 'formatGraphSummary'
  readonly 'helper:designer-steps': 'commitStep' | 'withCommits'
  readonly 'helper:step-edit': 'normalizeStepEdit'
  readonly 'helper:unit-kinds': 'UNIT_KINDS' | 'unitConfigTarget' | 'draftTemplateId'
  readonly 'helper:unit-form': 'unitFormRows'
  readonly 'helper:palette-item-rows': 'PALETTE_MARKS' | 'itemRow'
  readonly 'helper:canvas-geometry':
    | 'findNodeElement'
    | 'HighlightTracker'
    | 'hitTestNode'
    | 'measureHostRect'
    | 'measureNodeRect'
    | 'nearestContainer'
    | 'snapWithGuides'
  readonly 'helper:unit-form-labels': 'columnLabels' | 'labelledRows'
  readonly 'helper:fragment-params': 'projectFragment' | 'fragmentCandidates' | 'nextFragmentParams'
  readonly 'helper:store-config': 'nextStoreConfig'
  readonly 'helper:unit-config-text': 'formatUnitConfig' | 'chooseUnitConfig' | 'unitTextFor'
  readonly 'helper:bar-status': 'barProblems' | 'barSync'
  readonly 'helper:extras-form': 'FORM_SECTION' | 'formValue'
  readonly 'helper:fragment-param-commit': 'fragmentParamCommit' | 'withoutParamDrafts'
  readonly 'helper:editor-toast': 'withToast'
  readonly 'helper:outline-menu': 'menuItems'
  readonly 'helper:palette-classify': 'classifyPartOrigin' | 'buildMaterialUrl'
  readonly 'helper:column-label': 'columnLabelFields' | 'columnLabelPatch'
  readonly 'helper:stored-text': 'pageWithStoredText' | 'holdsUnstoredEdits' | 'draftWithStoredText'
  readonly 'helper:structure-ops':
    | 'applyBatchNodes'
    | 'applyCopyNode'
    | 'applyMoveNode'
    | 'applyNodeExtrasPatch'
    | 'applyWrapFragment'
    | 'getSiblingBounds'
    | 'safeParseJson'
  readonly 'helper:step-chain-ops': 'chosenIds' | 'stepWithArg' | 'withoutStep'
  readonly 'helper:step-lists': 'stepListView'
  readonly 'helper:step-row': 'stepRow'
  readonly 'helper:prop-field-patch': 'normalizePropFieldPatch'
  readonly 'helper:agent-layer': 'MESSAGE_PREFIX' | 'AGENT_SECTION' | 'describeText' | 'agentValue'
  readonly 'helper:graph-projection':
    | 'buildContractRows'
    | 'collectTraceAndImpact'
    | 'emptyGraphView'
    | 'localizeGraphKind'
    | 'DEPTH_OPTIONS'
    | 'IContractRow'
    | 'IInspectorRelation'
    | 'IKindChip'
    | 'IMapEdge'
    | 'IMapNode'
  readonly 'helper:add-page-draft':
    | 'PAGE_ID_PATTERN'
    | 'AddPageField'
    | 'nextPageId'
    | 'routeOf'
    | 'editedDraft'
    | 'submittedRoute'
  readonly 'helper:unit-form-values': 'flowTransitionsText' | 'storedColumnValue'
  readonly 'helper:http-controller': 'HttpController' | 'httpLabel'
  readonly 'helper:canvas-path': 'pathTo' | 'breadcrumbRows' | 'partsOnPath'
  readonly 'helper:extras-section-specs': 'SECTIONS'
  readonly 'helper:step-arg-items': 'argItem'
  readonly 'helper:step-text': 'pageWithStepText'
  readonly 'helper:designer-inspector':
    | 'kindOptions'
    | 'axisRows'
    | 'primaryToggle'
    | 'regionTiles'
    | 'removalTitle'
  readonly 'helper:designer-removal': 'countPlan' | 'deletePlan' | 'confirmPlan'
  readonly 'helper:api-origin': 'setPartApiOrigin' | 'partApiUrl'
  readonly 'helper:selection-rows':
    | 'buildLayerRows'
    | 'buildPropRows'
    | 'collectProjectMaterials'
    | 'emptySelection'
    | 'LITERAL'
    | 'STYLE_ADD_OPTIONS'
    | 'UNSET'
  readonly 'helper:layout-selects': 'layoutSelects'
  readonly 'helper:structure-request': 'applyLocalFallback' | 'buildEditRequest'
  readonly 'helper:json-object': 'readJsonObject'
  readonly 'helper:designer-commit': 'NO_COMMIT' | 'planDesignerCommit'
  readonly 'helper:drop-placement': 'resolveDropPlacement'
  readonly 'helper:graph-index': 'buildGraphNodeIndex'
  readonly 'helper:session': 'probeLocalDevHealth' | 'loadTicketSession'
  readonly 'helper:surface-tokens': 'SURFACE_STEPS' | 'surfaceStep' | 'withSurfaceStep'
  readonly 'helper:unit-form-new': 'UNIT_FORM_NEW_ENTRY' | 'unitFormFreeName'
  readonly 'helper:class-name-patch': 'applyPatchOrClassName'
  readonly 'helper:bar-segments': 'barSegments'
  readonly 'helper:name-lists': 'parseNameLists' | 'nameListsText'
  readonly 'helper:palette-filter': 'matchesPalette'
  readonly 'helper:layout-field-patch': 'LAYOUT_UNSET' | 'layoutFieldPatch'
  readonly 'helper:unit-form-ops': 'applyUnitFormOp'
  readonly 'helper:column-cell-props': 'readCellProps' | 'cellPropsText' | 'cellPropsFields'
  readonly 'helper:page-title': 'resolvePageTitle' | 'resolveTextValues'
  readonly 'helper:boot': 'detectInitialLocale' | 'detectInitialThemeMode'
  readonly 'helper:unit-form-kinds':
    | 'UNIT_FORM_KINDS'
    | 'UnitFormSection'
    | 'UNIT_FORM_ENTRIES'
    | 'HOOK_VALUE_TYPES'
    | 'isHookFormKind'
    | 'unitFormKindOf'
    | 'ERROR_SEVERITIES'
    | 'MODEL_FIELD_TYPES'
    | 'UNIT_FORM_COLUMNS'
  readonly 'helper:landed-page': 'landedPage'
  readonly 'helper:designer-fields': 'DesignerField' | 'fieldRows' | 'cellTexts'
  readonly 'helper:extras-patch': 'extrasPatch'
  readonly 'helper:step-path':
    | 'valueAt'
    | 'withValueAt'
    | 'stepKey'
    | 'stepOwner'
    | 'toggledStepMore'
    | 'remapStepMore'
  readonly 'helper:unit-form-entries': 'unitFormEntries'
  readonly 'helper:step-resource-ops': 'resourceOperations' | 'operationChoices'
  readonly 'helper:page-settings-patch':
    | 'pageStoreIds'
    | 'normalizePageSettingsChange'
    | 'routeDraftAfterWrite'
    | 'layoutDraftAfterWrite'
  readonly 'helper:step-unit-list': 'isUnitKind' | 'addChoices' | 'unitChips'
  readonly 'helper:canvas-tools': 'toolRows'
  readonly 'helper:palette-category': 'resolvePaletteCategory'
  readonly 'helper:layout-choices':
    | 'layoutButtons'
    | 'wrapChoices'
    | 'justifyChoices'
    | 'spacingChoices'
    | 'countChoices'
  readonly 'helper:open-target': 'readOpenAddress' | 'openView'
  readonly 'helper:designer-region-edit': 'wholeOf' | 'regionAction'
  readonly 'helper:condition-text': 'DERIVE_PREFIX' | 'conditionRef' | 'conditionText'
  readonly 'helper:layout-params': 'layoutParamRows' | 'layoutParamChange'
  readonly 'helper:unit-form-choices': 'unitFormChoices'
  readonly 'helper:tree':
    | 'ARIA_KEYS'
    | 'BASELINE'
    | 'bindingText'
    | 'buildPartLookup'
    | 'chainOf'
    | 'clone'
    | 'collectContextsInScope'
    | 'collectIds'
    | 'COLUMN_FORMATS'
    | 'countNodes'
    | 'FREE_AXES'
    | 'freshId'
    | 'GRID'
    | 'GUIDE_SNAP'
    | 'inferColumns'
    | 'isBinding'
    | 'isEventRef'
    | 'isItemBinding'
    | 'liveRow'
    | 'locate'
    | 'lookupPart'
    | 'snap'
    | 'STYLE_PROPS'
    | 'IPartLookup'
  readonly 'helper:unit-form-typed': 'typedCell' | 'shownText'
  readonly 'helper:column-header-patch': 'columnHeaderFields' | 'columnHeaderPatch'
  readonly 'helper:extras-fields':
    | 'fieldText'
    | 'EXTRAS_DEFAULTS'
    | 'FORM_ENGINE_BUILTIN'
    | 'MOTION_PRESETS'
    | 'formSwitchFields'
    | 'nodeExtrasFields'
    | 'shownExtrasFields'
  readonly 'helper:event-options': 'handledEvents' | 'addableEvents' | 'eventOptions'
  readonly 'helper:step-rows': 'stepRows'
  readonly 'helper:project-access': 'isProjectReadOnly'
  readonly 'helper:palette-lists':
    | 'PALETTE_FAVOURITES_LIMIT'
    | 'PALETTE_RECENT_LIMIT'
    | 'withFront'
    | 'without'
  readonly 'messages:studio': 'studioMessages'
  readonly 'rules:editor-keys': never
  readonly 'style:shadcn:system-preferences': never
  readonly 'style:shadcn:side-panel': never
  readonly 'style:shadcn:alert': never
  readonly 'style:shadcn:preset-card': never
  readonly 'style:shadcn:header-bar': never
  readonly 'style:shadcn:token-swatch': never
  readonly 'style:shadcn:page-links': never
  readonly 'style:shadcn:panel': never
  readonly 'style:shadcn:sign-in': never
  readonly 'style:shadcn:table': never
  readonly 'style:shadcn:side-nav': never
  readonly 'style:shadcn:choice-card': never
  readonly 'style:shadcn:menu-row': never
  readonly 'style:shadcn:list-page': never
  readonly 'style:shadcn:toast': never
  readonly 'style:shadcn:stats': never
  readonly 'style:shadcn:line-tabs': never
  readonly 'style:shadcn:pipeline': never
  readonly 'style:shadcn:editor-canvas': never
  readonly 'style:shadcn:editor-bar': never
  readonly 'style:shadcn:button': never
  readonly 'style:shadcn:form': never
  readonly 'style:shadcn:menu': never
  readonly 'style:shadcn:wizard': never
  readonly 'style:shadcn:tailwind': never
  readonly 'style:shadcn:field-error': never
  readonly 'style:shadcn:card': never
  readonly 'style:shadcn:drawer-panel': never
  readonly 'style:shadcn:tokens-light': never
  readonly 'style:shadcn:map': never
  readonly 'style:shadcn:status-mark': never
  readonly 'style:shadcn:icon-target': never
  readonly 'style:shadcn:inspector': never
  readonly 'style:shadcn:side-panel-phone': never
  readonly 'style:shadcn:choice-grid': never
  readonly 'style:shadcn:overview-page': never
  readonly 'style:shadcn:tokens-dark': never
  readonly 'style:shadcn:field-control': never
  readonly 'style:shadcn:elements': never
  readonly 'style:shadcn:empty-state': never
  readonly 'style:shadcn:tabs': never
  readonly 'style:shadcn:dialog': never
  readonly 'style:shadcn:rail': never
  readonly 'style:shadcn:top-bar': never
  readonly 'style:shadcn:settings-page': never
  readonly 'style:shadcn:tokens-base': never
  readonly 'style:shadcn:page-head': never
  readonly 'style:shadcn:activity-feed': never
  readonly 'style:shadcn:text-helpers': never
  readonly 'style:shadcn:compact-choice': never
  readonly 'style:shadcn:quick-link': never
  readonly 'style:shadcn:rail-tree': never
  readonly 'style:shadcn:top-bar-narrow': never
  readonly 'style:shadcn:editor-panes': never
  readonly 'part:shadcn:command-empty': 'ShadcnCommandEmpty'
  readonly 'part:shadcn:calendar-heading': 'ShadcnCalendarHeading'
  readonly 'part:shadcn:carousel-next': 'ShadcnCarouselNext'
  readonly 'part:shadcn:select-trigger': 'ShadcnSelectTrigger'
  readonly 'part:shadcn:tabs': 'ShadcnTabs'
  readonly 'part:shadcn:kbd': 'ShadcnKbd'
  readonly 'part:shadcn:section-badge': 'ShadcnSectionBadge'
  readonly 'part:shadcn:live-region': 'ShadcnLiveRegion'
  readonly 'part:shadcn:card-title': 'ShadcnCardTitle'
  readonly 'part:shadcn:alert-dialog-description': 'ShadcnAlertDialogDescription'
  readonly 'part:shadcn:breadcrumb-separator': 'ShadcnBreadcrumbSeparator'
  readonly 'part:shadcn:pagination': 'ShadcnPagination'
  readonly 'part:shadcn:radio-card': 'ShadcnRadioCard'
  readonly 'part:shadcn:calendar-previous': 'ShadcnCalendarPrevious'
  readonly 'part:shadcn:collapsible-content': 'ShadcnCollapsibleContent'
  readonly 'part:shadcn:tooltip': 'ShadcnTooltip'
  readonly 'part:shadcn:card-header': 'ShadcnCardHeader'
  readonly 'part:shadcn:input-otp': 'ShadcnInputOtp'
  readonly 'part:shadcn:swatch': 'ShadcnSwatch'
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
  readonly 'part:shadcn:cell-input': 'ShadcnCellInput'
  readonly 'part:shadcn:empty': 'ShadcnEmpty'
  readonly 'part:shadcn:menubar': 'ShadcnMenubar'
  readonly 'part:shadcn:progress': 'ShadcnProgress'
  readonly 'part:shadcn:alert-dialog-content': 'ShadcnAlertDialogContent'
  readonly 'part:shadcn:sheet-content': 'ShadcnSheetContent'
  readonly 'part:shadcn:alert-dialog': 'ShadcnAlertDialog'
  readonly 'part:shadcn:dropdown-menu-trigger': 'ShadcnDropdownMenuTrigger'
  readonly 'part:shadcn:nav-item': 'ShadcnNavItem'
  readonly 'part:shadcn:nav-toggle': 'ShadcnNavToggle'
  readonly 'part:shadcn:section-header': 'ShadcnSectionHeader'
  readonly 'part:shadcn:input': 'ShadcnInput'
  readonly 'part:shadcn:breadcrumb-link': 'ShadcnBreadcrumbLink'
  readonly 'part:shadcn:pagination-next': 'ShadcnPaginationNext'
  readonly 'part:shadcn:calendar-next': 'ShadcnCalendarNext'
  readonly 'part:shadcn:alert': 'ShadcnAlert'
  readonly 'part:shadcn:dropdown-menu-item': 'ShadcnDropdownMenuItem'
  readonly 'part:shadcn:accordion': 'ShadcnAccordion'
  readonly 'part:shadcn:skeleton': 'ShadcnSkeleton'
  readonly 'part:shadcn:select-content': 'ShadcnSelectContent'
  readonly 'part:shadcn:segmented': 'ShadcnSegmented'
  readonly 'part:shadcn:separator': 'ShadcnSeparator'
  readonly 'part:shadcn:heading': 'ShadcnHeading'
  readonly 'part:shadcn:input-otp-separator': 'ShadcnInputOtpSeparator'
  readonly 'part:shadcn:toast': 'ShadcnToast'
  readonly 'part:shadcn:collapsible-trigger': 'ShadcnCollapsibleTrigger'
  readonly 'part:shadcn:stepper-step': 'ShadcnStepperStep'
  readonly 'part:shadcn:dialog-header': 'ShadcnDialogHeader'
  readonly 'part:shadcn:segment': 'ShadcnSegment'
  readonly 'part:shadcn:hover-card': 'ShadcnHoverCard'
  readonly 'part:shadcn:carousel-dot': 'ShadcnCarouselDot'
  readonly 'part:shadcn:checkbox': 'ShadcnCheckbox'
  readonly 'part:shadcn:mark': 'ShadcnMark'
  readonly 'part:shadcn:table-header': 'ShadcnTableHeader'
  readonly 'part:shadcn:label': 'ShadcnLabel'
  readonly 'part:shadcn:alert-dialog-title': 'ShadcnAlertDialogTitle'
  readonly 'part:shadcn:dropdown-menu': 'ShadcnDropdownMenu'
  readonly 'part:shadcn:accordion-trigger': 'ShadcnAccordionTrigger'
  readonly 'part:shadcn:slider': 'ShadcnSlider'
  readonly 'part:shadcn:hover-card-trigger': 'ShadcnHoverCardTrigger'
  readonly 'part:shadcn:stepper': 'ShadcnStepper'
  readonly 'part:shadcn:command-input': 'ShadcnCommandInput'
  readonly 'part:shadcn:alert-title': 'ShadcnAlertTitle'
  readonly 'part:shadcn:alert-dialog-close': 'ShadcnAlertDialogClose'
  readonly 'part:shadcn:spinner': 'ShadcnSpinner'
  readonly 'part:shadcn:carousel-content': 'ShadcnCarouselContent'
  readonly 'part:shadcn:radio-group-item': 'ShadcnRadioGroupItem'
  readonly 'part:shadcn:carousel-previous': 'ShadcnCarouselPrevious'
  readonly 'part:shadcn:dropdown-menu-content': 'ShadcnDropdownMenuContent'
  readonly 'part:shadcn:carousel': 'ShadcnCarousel'
  readonly 'part:shadcn:alert-dialog-trigger': 'ShadcnAlertDialogTrigger'
  readonly 'part:shadcn:alert-dialog-cancel': 'ShadcnAlertDialogCancel'
  readonly 'part:shadcn:breadcrumb-item': 'ShadcnBreadcrumbItem'
  readonly 'part:shadcn:table-body': 'ShadcnTableBody'
  readonly 'part:shadcn:toggle-group': 'ShadcnToggleGroup'
  readonly 'part:shadcn:context-menu': 'ShadcnContextMenu'
  readonly 'part:shadcn:dialog-title': 'ShadcnDialogTitle'
  readonly 'part:shadcn:popover-content': 'ShadcnPopoverContent'
  readonly 'part:shadcn:toggle': 'ShadcnToggle'
  readonly 'part:shadcn:dialog': 'ShadcnDialog'
  readonly 'part:shadcn:popover': 'ShadcnPopover'
  readonly 'part:shadcn:toast-close': 'ShadcnToastClose'
  readonly 'part:shadcn:cell-select-option': 'ShadcnCellSelectOption'
  readonly 'part:shadcn:accordion-item': 'ShadcnAccordionItem'
  readonly 'part:shadcn:textarea': 'ShadcnTextarea'
  readonly 'part:shadcn:dialog-close': 'ShadcnDialogClose'
  readonly 'part:shadcn:button': 'ShadcnButton'
  readonly 'part:shadcn:tabs-list': 'ShadcnTabsList'
  readonly 'part:shadcn:stepper-list': 'ShadcnStepperList'
  readonly 'part:shadcn:dialog-content': 'ShadcnDialogContent'
  readonly 'part:shadcn:toast-title': 'ShadcnToastTitle'
  readonly 'part:shadcn:scroll-area': 'ShadcnScrollArea'
  readonly 'part:shadcn:table': 'ShadcnTable'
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
  readonly 'part:shadcn:stepper-panel': 'ShadcnStepperPanel'
  readonly 'part:shadcn:alert-description': 'ShadcnAlertDescription'
  readonly 'part:shadcn:cell-number': 'ShadcnCellNumber'
  readonly 'part:shadcn:dropdown-menu-shortcut': 'ShadcnDropdownMenuShortcut'
  readonly 'part:shadcn:tooltip-trigger': 'ShadcnTooltipTrigger'
  readonly 'part:shadcn:dialog-description': 'ShadcnDialogDescription'
  readonly 'part:shadcn:command-item': 'ShadcnCommandItem'
  readonly 'part:shadcn:resizable': 'ShadcnResizable'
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
  readonly 'part:shadcn:icon': 'ShadcnIcon'
  readonly 'part:shadcn:resizable-panel': 'ShadcnResizablePanel'
  readonly 'part:shadcn:toast-description': 'ShadcnToastDescription'
  readonly 'part:shadcn:dialog-trigger': 'ShadcnDialogTrigger'
  readonly 'part:shadcn:input-otp-slot': 'ShadcnInputOtpSlot'
  readonly 'part:shadcn:drawer-content': 'ShadcnDrawerContent'
  readonly 'part:shadcn:select-item': 'ShadcnSelectItem'
  readonly 'part:shadcn:resizable-handle': 'ShadcnResizableHandle'
  readonly 'part:shadcn:alert-dialog-action': 'ShadcnAlertDialogAction'
  readonly 'part:shadcn:table-row': 'ShadcnTableRow'
  readonly 'part:shadcn:card-content': 'ShadcnCardContent'
  readonly 'part:shadcn:calendar-day': 'ShadcnCalendarDay'
  readonly 'part:shadcn:pagination-ellipsis': 'ShadcnPaginationEllipsis'
  readonly 'part:shadcn:link-button': 'ShadcnLinkButton'
  readonly 'part:shadcn:card-description': 'ShadcnCardDescription'
  readonly 'part:shadcn:tooltip-content': 'ShadcnTooltipContent'
  readonly 'part:shadcn:cell-select': 'ShadcnCellSelect'
  readonly 'part:shadcn:toggle-group-item': 'ShadcnToggleGroupItem'
  readonly 'part:shadcn:tabs-content': 'ShadcnTabsContent'
  readonly 'part:shadcn:badge': 'ShadcnBadge'
  readonly 'part:studio:code-editor': 'StudioCodeEditor'
  readonly 'part:studio:code-block': 'StudioCodeBlock'
  readonly 'part:studio:shell': 'StudioShell'
  readonly 'part:studio:agent-map-bridge': 'AgentMapBridge'
  readonly 'part:studio:toolbar': 'StudioToolbar'
  readonly 'part:studio:layer-kv-row': 'StudioLayerKvRow'
  readonly 'part:studio:canvas': 'StudioCanvas'
  readonly 'part:studio:drag-source': 'StudioDragSource'
  readonly 'part:studio:part-preview': 'StudioPartPreview'
  readonly 'part:studio:layout-board': 'StudioLayoutBoard'
  readonly 'part:studio:drop-target': 'StudioDropTarget'
  readonly 'part:studio:template-banner': 'StudioTemplateBanner'
  readonly 'part:studio:source-row': 'StudioSourceRow'
  readonly 'part:studio:remote-watch': 'RemoteWatch'
  readonly 'part:router:outlet': 'RouterOutlet'
  readonly 'part:router:link': 'RouterLink'
  readonly 'rules:graphics:map-gestures': never
  readonly 'rules:graphics:map-scene': never
  readonly 'rules:graphics:map-labels': never
  readonly 'rules:graphics:map-panels': never
  readonly 'rules:graphics:map-colors': never
  readonly 'rules:graphics:map-layers': never
  readonly 'rules:graphics:map-camera': never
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
}

export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]

export type IProjectEffectContextMap = {
  readonly 'apply-i18n-text': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'remove-node': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-point-agent': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'sync-remote': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'integrations-action': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly project: IStoreHandle<IProjectStoreState_project> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-agent-event': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'undo-change': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'select-node': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'hover-node': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly draft: IStoreHandle<IProjectStoreState_draft> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-theme': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'binding-picker': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-fragment-editor': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly fragment: IStoreHandle<IProjectStoreState_fragment>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'create-unit': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-clear-focus': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-graph-query': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'switch-router': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'add-event': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'apply-page-settings': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-toggle-kind': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'unit-form-edit': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'designer-select': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly designer: IStoreHandle<IProjectStoreState_designer>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'unit-draft-change': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'switch-target': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'designer-field': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly designer: IStoreHandle<IProjectStoreState_designer> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly redo: {
    readonly detail: IProjectModel_studio_void
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-open-editor': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly undo: {
    readonly detail: IProjectModel_studio_void
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'patch-node': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-layout-designer': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly designer: IStoreHandle<IProjectStoreState_designer>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-copy-address': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {}
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-locale': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'save-behaviour-code': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly behaviour: IStoreHandle<IProjectStoreState_behaviour>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'sign-out': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'save-resource-request': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'load-studio': {
    readonly detail: IProjectModel_studio_void
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly fragment: IStoreHandle<IProjectStoreState_fragment>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-add-page': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-theme-token': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'fragment-param-draft': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'pull-agent-activity': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'apply-layout': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'insert-node': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'designer-close': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly designer: IStoreHandle<IProjectStoreState_designer>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'switch-http': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'record-paint': {
    readonly detail: IProjectModel_studio_void
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'publish-build': {
    readonly detail: IProjectModel_studio_void
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-depth-change': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'structure-op': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'designer-write': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'edit-add-page': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-palette-parent': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-fragment-param': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'report-viewing': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'save-store': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'pull-changes': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'data-generate': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'apply-state': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-step-more': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'designer-save': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly designer: IStoreHandle<IProjectStoreState_designer>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'switch-page': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-fragment-params': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly fragment: IStoreHandle<IProjectStoreState_fragment>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-source': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly project: IStoreHandle<IProjectStoreState_project> }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'designer-apply': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly designer: IStoreHandle<IProjectStoreState_designer>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'save-unit-config': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'record-palette-drag': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly palette: IStoreHandle<IProjectStoreState_palette> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'graph-select': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'message-edit': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'reload-frame': {
    readonly detail: IProjectModel_studio_void
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'edit-extras': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-behaviour-code': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly behaviour: IStoreHandle<IProjectStoreState_behaviour>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-select-mode': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'create-page': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-palette-favourite': {
    readonly detail: IProjectModel_studio_action
    readonly stores: { readonly palette: IStoreHandle<IProjectStoreState_palette> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'move-free-node': {
    readonly detail: IProjectModel_studio_action
    readonly stores: {
      readonly draft: IStoreHandle<IProjectStoreState_draft>
      readonly project: IStoreHandle<IProjectStoreState_project>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly 'dev-server': IProjectResourceMap['dev-server'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
}

export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> =
  IProjectEffectContextMap[Id]

export type IProjectDeriveDepsMap = {
  readonly 'layout-params-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'canvas-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'data-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'layer-extras-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'page-settings-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'boundary-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'theme-token-view': { readonly ui: IProjectStoreState_ui }
  readonly 'column-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'designer-view': {
    readonly designer: IProjectStoreState_designer
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'palette-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
    readonly draft: IProjectStoreState_draft
    readonly palette: IProjectStoreState_palette
  }
  readonly selection: {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'selection-depth': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'prop-field-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'agent-map-view': { readonly ui: IProjectStoreState_ui }
  readonly 'asset-view': { readonly ui: IProjectStoreState_ui }
  readonly 'unit-config-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'fragment-param-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'fragment-save-view': { readonly ui: IProjectStoreState_ui }
  readonly 'messages-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'outline-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'binding-picker-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'toast-view': { readonly ui: IProjectStoreState_ui }
  readonly 'surface-view': {
    readonly draft: IProjectStoreState_draft
    readonly ui: IProjectStoreState_ui
  }
  readonly palette: {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'data-builder-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'project-http-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'event-chains-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'request-form-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'editor-bar-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'code-view': { readonly project: IProjectStoreState_project }
  readonly 'project-router-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'integrations-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'fragments-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
    readonly fragment: IProjectStoreState_fragment
  }
  readonly 'unit-form-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'behaviour-view': {
    readonly behaviour: IProjectStoreState_behaviour
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'state-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'unit-draft-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'graph-view': {
    readonly project: IProjectStoreState_project
    readonly draft: IProjectStoreState_draft
    readonly ui: IProjectStoreState_ui
  }
  readonly 'layout-editor-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'toolbar-view': {
    readonly draft: IProjectStoreState_draft
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
  readonly 'dataset-view': {
    readonly project: IProjectStoreState_project
    readonly ui: IProjectStoreState_ui
  }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
