// GENERATED project types for migaia/part-console. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId = 'forms' | 'session' | 'ui' | 'catalog'
export type IProjectDeriveId =
  | 'workspace-wizard-view'
  | 'shell-nav-view'
  | 'command-palette-view'
  | 'data-view'
  | 'project-map-view'
  | 'members-outbox-view'
  | 'workspace-view'
  | 'materials-integrations-view'
  | 'shell-view'
  | 'data-materials-view'
  | 'platform-catalog-view'
  | 'governance-view'
  | 'project-view'
  | 'project-dialogs-view'
  | 'platform-admin-view'
  | 'presets-audit-view'
  | 'governance-editor-view'
  | 'materials-tokens-view'
  | 'session-summary'
  | 'home-view'
  | 'builds-audit-view'
export type IProjectResourceId = 'catalog'
export type IProjectEffectId =
  | 'toggle-advanced'
  | 'close-dialog'
  | 'copy-address'
  | 'restore-version'
  | 'create-project'
  | 'load-copy-workspaces'
  | 'copy-title-change'
  | 'navigate-home'
  | 'set-local-depth'
  | 'validate-proj'
  | 'remove-member'
  | 'set-theme'
  | 'set-member-role'
  | 'gov-confirm-ship'
  | 'open-palette'
  | 'open-edit-role'
  | 'toggle-rail-domain'
  | 'create-tenant'
  | 'enqueue-build'
  | 'gov-save-asset'
  | 'close-dialog-if-ok'
  | 'gov-open-create'
  | 'rename-tenant'
  | 'select-tenant'
  | 'rollback-env'
  | 'open-link-folder'
  | 'set-locale'
  | 'close-menus'
  | 'auth-login'
  | 'sync-project-governance'
  | 'auth-forgot'
  | 'open-governance-domain'
  | 'validate-ws'
  | 'open-dialog'
  | 'create-preset'
  | 'set-data-tab'
  | 'gov-open-edit'
  | 'toggle-menu'
  | 'open-edit-grant'
  | 'auth-signup'
  | 'dismiss-toast'
  | 'open-editor'
  | 'copy-text'
  | 'navigate'
  | 'proj-title-change'
  | 'gov-delete-asset'
  | 'select-map-node'
  | 'promote-env'
  | 'set-sync-decision'
  | 'open-build-log'
  | 'toggle-tenant-menu'
  | 'auth-logout'
  | 'revoke-workspace'
  | 'open-governance-kind'
  | 'invite-member'
  | 'toggle-rail'
  | 'gov-open-ship'
  | 'close-palette'
  | 'auth-reset'
  | 'navigate-project-tab'
  | 'confirm-sync-governance'
  | 'auth-accept-invite'
  | 'ws-title-change'
  | 'auth-create-pat'
  | 'validate-copy'
  | 'navigate-demo'
  | 'copy-project'
  | 'gov-open-preview'
  | 'grant-workspace'
  | 'create-workspace'
export type IProjectPartId =
  | 'console-auth-field'
  | 'status-pill'
  | 'console-mini-map'
  | 'console-form-box'
  | 'console-action-btn'
  | 'console-code-editor'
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
  | 'layout:scale-region'
  | 'layout:splitter'
  | 'layout:native-region'
  | 'layout:card-region'
  | 'layout:region'
  | 'layout:shell-grid'
  | 'layout:control'
  | 'layout:grid'
  | 'router:outlet'
  | 'router:link'
  | 'studio:library-browser'
  | 'studio:sidebar'
  | 'studio:asset-picker'
  | 'studio:advanced-tools'
  | 'studio:a11y-editor'
  | 'studio:event-add'
  | 'studio:preset-block-form'
  | 'studio:audit-table'
  | 'studio:layout-editor'
  | 'studio:structure-toolbar'
  | 'studio:code-block'
  | 'studio:theme-token-editor'
  | 'studio:unit-creator'
  | 'studio:fragment-params'
  | 'studio:palette-group'
  | 'studio:dataset-editor'
  | 'studio:editor-bar'
  | 'studio:shell'
  | 'studio:prop-field-row'
  | 'studio:event-step-row'
  | 'studio:layer-extras-section'
  | 'studio:toolbar'
  | 'studio:status-badge'
  | 'studio:boundary-section'
  | 'studio:member-list'
  | 'studio:state-editor'
  | 'studio:layer-kv-row'
  | 'studio:fragment-editor'
  | 'studio:canvas'
  | 'studio:event-chain-row'
  | 'studio:fragments-list'
  | 'studio:store-card'
  | 'studio:outline'
  | 'studio:part-preview'
  | 'studio:column-header'
  | 'studio:palette-item'
  | 'studio:expressive-inspector'
  | 'studio:layout-designer'
  | 'studio:preset-preview'
  | 'studio:template-banner'
  | 'studio:column-cell-config'
  | 'studio:source-row'
  | 'studio:unit-config-panel'
  | 'studio:surface-tokens'
  | 'studio:agent-map-panel'
  | 'studio:derive-row'
  | 'studio:free-box-row'
  | 'studio:column-row'
  | 'studio:layouts-list'
  | 'studio:page-settings-panel'
  | 'studio:command-bar'
  | 'studio:release-pipeline'
  | 'studio:inspector-section'
  | 'studio:behaviour-code-panel'
export type IProjectContextId = never

export type IProjectModel_console_action_input = {
  readonly action?: string
  readonly mode?: string
  readonly rowId?: string
  readonly fieldId?: string
  readonly newProjectId?: string
}
export type IProjectModel_project_model = {
  readonly newProjectId: string
  readonly newProjectTitle: string
  readonly newProjectPreset?: string
}
export type IProjectModel_catalog_scope_query = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}
export type IProjectModel_login_model = {
  readonly loginEmail: string
  readonly loginPassword: string
}
export type IProjectModel_auth_action_input = {
  readonly action?: string
}
export type IProjectModel_catalog_mutation_result = {
  readonly output?: Readonly<Record<string, unknown>>
  readonly error?: Readonly<Record<string, unknown>>
}
export type IProjectModel_catalog_mutation_input = {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
}
export type IProjectModel_catalog_list_result = {
  readonly items: readonly unknown[]
}
export type IProjectModel_catalog_me_result = {
  readonly user?: Readonly<Record<string, unknown>>
  readonly tenants?: readonly unknown[]
}
export type IProjectModel_catalog_map_result = {
  readonly nodes: readonly unknown[]
  readonly edges: readonly unknown[]
}
export type IProjectModel_action_result = {
  readonly ok: boolean
  readonly message?: string
}

export type IProjectStoreState_forms = {
  readonly newTenantName: string
  readonly renameTenantName: string
  readonly inviteEmail: string
  readonly inviteRole: string
  readonly inviteRows: readonly {
    readonly id: string
    readonly email: string
    readonly role: string
  }[]
  readonly newWorkspaceId: string
  readonly newWorkspaceTitle: string
  readonly newProjectId: string
  readonly newProjectTitle: string
  readonly newProjectScope: string
  readonly newProjectPreset: string
  readonly newProjectKind: string
  readonly newProjectThemeMode: string
  readonly newProjectEntryCss: string
  readonly newProjectRepoUrl: string
  readonly newProjectCustomScript: string
  readonly projectIdError: string
  readonly copySourceProject: string
  readonly copyTargetTenant: string
  readonly copyTargetWorkspace: string
  readonly copyTargetProject: string
  readonly copyTargetTitle: string
  readonly presetId: string
  readonly presetName: string
  readonly presetStyle: string
  readonly presetBaseColor: string
  readonly presetRadius: string
  readonly presetFields: readonly {
    readonly id: string
    readonly key: string
    readonly value: string
  }[]
  readonly newLibraryId: string
  readonly newLibraryScope: string
  readonly materialView: string
  readonly promoteFromEnv: string
  readonly promoteToEnv: string
  readonly rollbackEnv: string
  readonly tokenName: string
}
export type IProjectStoreState_session = Record<string, unknown>
export type IProjectStoreState_ui = {
  readonly menuOpen: boolean
  readonly tenantMenuOpen: boolean
  readonly paletteOpen: boolean
  readonly paletteQuery: string
  readonly dismissedToast: string
  readonly createWsOpen: boolean
  readonly createTenantOpen: boolean
  readonly editRoleOpen: boolean
  readonly editGrantOpen: boolean
  readonly selectedMemberId: string
  readonly selectedMemberName: string
  readonly selectedMemberRole: string
  readonly grantWorkspaceId: string
  readonly grantAccess: string
  readonly createProjOpen: boolean
  readonly createProjStep: number
  readonly wizardAdvancedOpen: boolean
  readonly copyProjOpen: boolean
  readonly buildLogOpen: boolean
  readonly buildLogTitle: string
  readonly buildLogText: string
  readonly rollbackConfirmOpen: boolean
  readonly saveVersionOpen: boolean
  readonly restoreVersionId: string
  readonly uploadAssetOpen: boolean
  readonly createLibOpen: boolean
  readonly inviteMemberOpen: boolean
  readonly createPresetOpen: boolean
  readonly dangerConfirmOpen: boolean
  readonly advancedSlugOpen: boolean
  readonly slugTouched: boolean
  readonly dialogNameError: string
  readonly dialogSlugError: string
  readonly searchQuery: string
  readonly statusFilter: string
  readonly roleFilter: string
  readonly scopeFilter: string
  readonly dataTab: string
  readonly selectedBuildId: string
  readonly versionNameDraft: string
  readonly assetNameDraft: string
  readonly copiedAssetHash: string
  readonly selectedNodeId: string
  readonly hoveredNodeId: string
  readonly mapSearch: string
  readonly mapKindFilter: string
  readonly mapShowUnused: boolean
  readonly mapViewMode: string
  readonly localGraphDepth: number
  readonly pointerX: number
  readonly pointerY: number
  readonly railCollapsed: boolean
  readonly tenantQuery: string
  readonly assetScope: string
  readonly assetDomain: string
  readonly assetKindFilter: string
  readonly assetSearch: string
  readonly expandedRailDomain: string
  readonly linkLocalOpen: boolean
  readonly linkLocalDir: string
  readonly linkLocalMetaDir: string
  readonly linkLocalFormat: string
  readonly linkCommandText: string
  readonly govEditorOpen: boolean
  readonly govPreviewOpen: boolean
  readonly govShipOpen: boolean
  readonly govEditMode: string
  readonly govDraftId: string
  readonly govDraftName: string
  readonly govDraftKind: string
  readonly govDraftVersion: string
  readonly govDraftSpec: string
  readonly govShipBump: string
  readonly govShipChannel: string
  readonly govShipChangelog: string
  readonly govDetailTab: string
  readonly govActiveAssetKey: string
  readonly govActiveAssetName: string
  readonly govActiveAssetMeta: string
  readonly govActiveAssetSpec: string
  readonly syncConflictOpen: boolean
  readonly syncConflicts: readonly unknown[]
  readonly syncLockedVersions: readonly unknown[]
  readonly syncDecisions: Record<string, unknown>
}
export type IProjectStoreState_catalog = Record<string, unknown>

export type IProjectStoreStateMap = {
  readonly forms: IProjectStoreState_forms
  readonly session: IProjectStoreState_session
  readonly ui: IProjectStoreState_ui
  readonly catalog: IProjectStoreState_catalog
}

export type IProjectResourceMap = {
  readonly catalog: {
    readonly me: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_me_result>
    readonly workspaces: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly projects: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly members: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly presets: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly governance: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly materials: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly builds: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly outbox: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly audit: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly projectMap: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_map_result>
    readonly mutate: (
      args?: IProjectModel_catalog_mutation_input
    ) => Promise<IProjectModel_catalog_mutation_result>
    readonly logout: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_mutation_result>
  }
}

export type IProjectUnitExports = {
  readonly 'store:forms': 'initialConsoleForms'
  readonly 'store:session': 'initialSession'
  readonly 'store:ui': 'initialUi'
  readonly 'store:catalog': 'initialCatalog'
  readonly 'derive:workspace-wizard-view': 'computeWorkspaceWizardView'
  readonly 'derive:shell-nav-view': 'computeShellNavView'
  readonly 'derive:command-palette-view': 'computeCommandPaletteView'
  readonly 'derive:data-view': 'computeDataView'
  readonly 'derive:project-map-view': 'computeProjectMapView'
  readonly 'derive:members-outbox-view': 'computeMembersOutboxView'
  readonly 'derive:workspace-view': 'computeWorkspaceView'
  readonly 'derive:materials-integrations-view': 'computeMaterialsIntegrationsView'
  readonly 'derive:shell-view': 'computeShellView'
  readonly 'derive:data-materials-view': 'computeDataMaterialsView'
  readonly 'derive:platform-catalog-view': 'computePlatformCatalogView'
  readonly 'derive:governance-view': 'computeGovernanceView'
  readonly 'derive:project-view': 'computeProjectView'
  readonly 'derive:project-dialogs-view': 'computeProjectDialogsView'
  readonly 'derive:platform-admin-view': 'computePlatformAdminView'
  readonly 'derive:presets-audit-view': 'computePresetsAuditView'
  readonly 'derive:governance-editor-view': 'computeGovernanceEditorView'
  readonly 'derive:materials-tokens-view': 'computeMaterialsTokensView'
  readonly 'derive:session-summary': 'computeSessionSummary'
  readonly 'derive:home-view': 'computeHomeView'
  readonly 'derive:builds-audit-view': 'computeBuildsAuditView'
  readonly 'resource:catalog':
    | 'fetchMe'
    | 'fetchWorkspaces'
    | 'fetchProjects'
    | 'fetchMembers'
    | 'fetchPresets'
    | 'fetchDevSessions'
    | 'fetchOrgSummary'
    | 'fetchGovernanceAssets'
    | 'fetchMaterials'
    | 'fetchBuilds'
    | 'fetchOutbox'
    | 'fetchAudit'
    | 'fetchProjectMap'
    | 'fetchMapNode'
    | 'fetchMaterialCenter'
    | 'fetchProjectIntegrations'
    | 'fetchPlatformIntegrations'
    | 'runCatalogMutation'
    | 'runCatalogLogout'
  readonly 'effect:toggle-advanced': 'runToggleAdvanced'
  readonly 'effect:close-dialog': 'runCloseDialog'
  readonly 'effect:copy-address': 'runCopyAddress'
  readonly 'effect:restore-version': 'runRestoreVersion'
  readonly 'effect:create-project': 'runCreateProject'
  readonly 'effect:load-copy-workspaces': 'runLoadCopyWorkspaces'
  readonly 'effect:copy-title-change': 'runCopyTitleChange'
  readonly 'effect:navigate-home': 'runNavigateHome'
  readonly 'effect:set-local-depth': 'runSetLocalDepth'
  readonly 'effect:validate-proj': 'runValidateProj'
  readonly 'effect:remove-member': 'runRemoveMember'
  readonly 'effect:set-theme': 'runSetTheme'
  readonly 'effect:set-member-role': 'runSetMemberRole'
  readonly 'effect:gov-confirm-ship': 'runGovConfirmShip'
  readonly 'effect:open-palette': 'runOpenPalette'
  readonly 'effect:open-edit-role': 'runOpenEditRole'
  readonly 'effect:toggle-rail-domain': 'runToggleRailDomain'
  readonly 'effect:create-tenant': 'runCreateTenant'
  readonly 'effect:enqueue-build': 'runEnqueueBuild'
  readonly 'effect:gov-save-asset': 'runGovSaveAsset'
  readonly 'effect:close-dialog-if-ok': 'runCloseDialogIfOk'
  readonly 'effect:gov-open-create': 'runGovOpenCreate'
  readonly 'effect:rename-tenant': 'runRenameTenant'
  readonly 'effect:select-tenant': 'runSelectTenant'
  readonly 'effect:rollback-env': 'runRollbackEnv'
  readonly 'effect:open-link-folder': 'runOpenLinkFolder'
  readonly 'effect:set-locale': 'runSetLocale'
  readonly 'effect:close-menus': 'runCloseMenus'
  readonly 'effect:auth-login': 'runAuthLogin'
  readonly 'effect:sync-project-governance': 'runSyncProjectGovernance'
  readonly 'effect:auth-forgot': 'runAuthForgot'
  readonly 'effect:open-governance-domain': 'runOpenGovernanceDomain'
  readonly 'effect:validate-ws': 'runValidateWs'
  readonly 'effect:open-dialog': 'runOpenDialog'
  readonly 'effect:create-preset': 'runCreatePreset'
  readonly 'effect:set-data-tab': 'runSetDataTab'
  readonly 'effect:gov-open-edit': 'runGovOpenEdit'
  readonly 'effect:toggle-menu': 'runToggleMenu'
  readonly 'effect:open-edit-grant': 'runOpenEditGrant'
  readonly 'effect:auth-signup': 'runAuthSignup'
  readonly 'effect:dismiss-toast': 'runDismissToast'
  readonly 'effect:open-editor': 'runOpenEditor'
  readonly 'effect:copy-text': 'runCopyText'
  readonly 'effect:navigate': 'runNavigate'
  readonly 'effect:proj-title-change': 'runProjTitleChange'
  readonly 'effect:gov-delete-asset': 'runGovDeleteAsset'
  readonly 'effect:select-map-node': 'runSelectMapNode'
  readonly 'effect:promote-env': 'runPromoteEnv'
  readonly 'effect:set-sync-decision': 'runSetSyncDecision'
  readonly 'effect:open-build-log': 'runOpenBuildLog'
  readonly 'effect:toggle-tenant-menu': 'runToggleTenantMenu'
  readonly 'effect:auth-logout': 'runAuthLogout'
  readonly 'effect:revoke-workspace': 'runRevokeWorkspace'
  readonly 'effect:open-governance-kind': 'runOpenGovernanceKind'
  readonly 'effect:invite-member': 'runInviteMember'
  readonly 'effect:toggle-rail': 'runToggleRail'
  readonly 'effect:gov-open-ship': 'runGovOpenShip'
  readonly 'effect:close-palette': 'runClosePalette'
  readonly 'effect:auth-reset': 'runAuthReset'
  readonly 'effect:navigate-project-tab': 'runNavigateProjectTab'
  readonly 'effect:confirm-sync-governance': 'runConfirmSyncGovernance'
  readonly 'effect:auth-accept-invite': 'runAuthAcceptInvite'
  readonly 'effect:ws-title-change': 'runWsTitleChange'
  readonly 'effect:auth-create-pat': 'runAuthCreatePat'
  readonly 'effect:validate-copy': 'runValidateCopy'
  readonly 'effect:navigate-demo': 'runNavigateDemo'
  readonly 'effect:copy-project': 'runCopyProject'
  readonly 'effect:gov-open-preview': 'runGovOpenPreview'
  readonly 'effect:grant-workspace': 'runGrantWorkspace'
  readonly 'effect:create-workspace': 'runCreateWorkspace'
  readonly 'model:console-action-input': never
  readonly 'model:project-model': never
  readonly 'model:catalog-scope-query': never
  readonly 'model:login-model': never
  readonly 'model:auth-action-input': never
  readonly 'model:catalog-mutation-result': never
  readonly 'model:catalog-mutation-input': never
  readonly 'model:catalog-list-result': never
  readonly 'model:catalog-me-result': never
  readonly 'model:catalog-map-result': never
  readonly 'model:action-result': never
  readonly 'helper:map-inspector': 'buildMapInspector'
  readonly 'helper:error-messages': 'localizeCatalogError'
  readonly 'helper:map-graph': 'parseProjectGraphWithMeta' | 'parseProjectGraph'
  readonly 'helper:client-sync-fetch': 'refreshProjectScope'
  readonly 'helper:auth-utils':
    | 'EMAIL_PATTERN'
    | 'acquireAuthLock'
    | 'releaseAuthLock'
    | 'hydrateUserPreferences'
  readonly 'helper:client-title': 'parseConsoleRoute' | 'resolveConsoleDocumentTitle'
  readonly 'helper:rail-scope': 'buildScopedRail'
  readonly 'helper:gov-records': 'collectGovernanceRecords'
  readonly 'helper:shell-nav-helpers': 'buildDomainNavItems'
  readonly 'helper:project-manifest': 'buildProjectManifestPreview'
  readonly 'helper:map-relations': 'buildMapRelations'
  readonly 'helper:audit-verbs': 'resolveAuditVerbKey'
  readonly 'helper:data-rows': 'resolveMaterialDisplay' | 'projectMapRows'
  readonly 'helper:nav':
    | 'CONSOLE_NAVIGATE_EVENT'
    | 'SLUG_PATTERN'
    | 'navigateTo'
    | 'saveLastTenant'
    | 'readLastTenant'
    | 'deriveSlugFromTitle'
  readonly 'helper:client-sync-route':
    | 'IConsoleSyncFetchers'
    | 'IConsoleSyncReader'
    | 'IConsoleSyncStore'
    | 'runConsoleRouteSync'
  readonly 'helper:project-chrome': 'buildProjectTabs' | 'buildLinkPreview'
  readonly 'helper:rail-org': 'buildOrgRail'
  readonly 'helper:audit-format': 'formatAuditSentence'
  readonly 'helper:map-contract': 'sanitizeLocationPath' | 'buildContractRows'
  readonly 'helper:part-props': 'buildActionBtnAttrs' | 'buildAuthInputProps'
  readonly 'helper:map-inspector-summary':
    | 'resolveNodeLocation'
    | 'buildMapDepthOptions'
    | 'buildProjectSummaryInspector'
  readonly 'helper:shell-crumbs': 'buildShellCrumbs'
  readonly 'helper:format':
    | 'bcp47Locale'
    | 'formatDateTime'
    | 'formatRelativeTime'
    | 'formatNumber'
    | 'formatBytes'
  readonly 'helper:preferences':
    | 'navigateTo'
    | 'readLastTenant'
    | 'saveLastTenant'
    | 'CONSOLE_DEFAULT_LOCALE'
    | 'resolveEffectiveTheme'
    | 'applyThemeMode'
    | 'readThemePreference'
    | 'saveThemePreference'
    | 'readLocalePreference'
    | 'saveLocalePreference'
  readonly 'helper:client-sync-boot': 'startConsoleClientSync'
  readonly 'helper:client-shortcuts': 'bindConsoleShortcuts' | 'MapNodeSelectionSync'
  readonly 'helper:token-labels': 'tokenDisplayLabel'
  readonly 'helper:gov-structured': 'buildGovStructuredModel'
  readonly 'helper:ws-health': 'buildWsHealth'
  readonly 'helper:map-filter': 'filterUnusedParts'
  readonly 'helper:shell-tenant-nav': 'buildTenantPages'
  readonly 'helper:rail-ws': 'buildWsRail'
  readonly 'helper:gov-labels': 'govScopeLabel' | 'govKindLabel'
  readonly 'helper:org-summary': 'buildOrgMatrix'
  readonly 'helper:action-utils':
    | 'writeField'
    | 'failAction'
    | 'succeedAction'
    | 'focusFieldById'
    | 'routeCoordsFromLocation'
    | 'parseCustomScripts'
    | 'bumpSemver'
  readonly 'helper:shell-parse': 'parseMe' | 'resolveTenantLabel' | 'leafCrumb'
  readonly 'messages:console': 'consoleMessages' | 'tConsole'
  readonly 'layout:auth-stage': never
  readonly 'theme:tianshu': never
  readonly 'part:console-auth-field': 'ConsoleAuthField'
  readonly 'part:status-pill': 'StatusPill'
  readonly 'part:console-mini-map': 'ConsoleMiniMap'
  readonly 'part:console-form-box': 'ConsoleFormBox'
  readonly 'part:console-action-btn': 'ConsoleActionBtn'
  readonly 'part:console-code-editor': 'ConsoleCodeEditor'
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
  readonly 'part:layout:scale-region': 'LayoutScaleRegion'
  readonly 'part:layout:splitter': 'LayoutSplitter'
  readonly 'part:layout:native-region': 'LayoutNativeRegion'
  readonly 'part:layout:card-region': 'LayoutCardRegion'
  readonly 'part:layout:region': 'LayoutRegion'
  readonly 'part:layout:shell-grid': 'LayoutShellGrid'
  readonly 'part:layout:control': 'LayoutControlAction' | 'LayoutControl'
  readonly 'part:layout:grid': 'LayoutGrid'
  readonly 'part:router:outlet': 'RouterOutlet'
  readonly 'part:router:link': 'RouterLink'
  readonly 'part:studio:library-browser': 'WorkbenchLibraryBrowser'
  readonly 'part:studio:sidebar': 'StudioSidebar'
  readonly 'part:studio:asset-picker': 'AssetPicker'
  readonly 'part:studio:advanced-tools': 'StudioAdvancedTools'
  readonly 'part:studio:a11y-editor': 'StudioA11yEditor'
  readonly 'part:studio:event-add': 'eventLabel' | 'StudioEventAdd'
  readonly 'part:studio:preset-block-form': 'StudioPresetBlockForm'
  readonly 'part:studio:audit-table': 'WorkbenchAuditTable'
  readonly 'part:studio:layout-editor': 'StudioLayoutEditor'
  readonly 'part:studio:structure-toolbar': 'StudioStructureToolbar'
  readonly 'part:studio:code-block': 'StudioCodeBlock'
  readonly 'part:studio:theme-token-editor': 'ThemeTokenEditor'
  readonly 'part:studio:unit-creator': 'StudioUnitCreator'
  readonly 'part:studio:fragment-params': 'StudioFragmentParams'
  readonly 'part:studio:palette-group': 'StudioPaletteGroup'
  readonly 'part:studio:dataset-editor': 'isDatasetKeyAllowed' | 'StudioDatasetEditor'
  readonly 'part:studio:editor-bar': 'StudioEditorBar'
  readonly 'part:studio:shell': 'shellShortcutOf' | 'StudioShell'
  readonly 'part:studio:prop-field-row': 'StudioPropFieldRow'
  readonly 'part:studio:event-step-row': 'StepList' | 'stepEditContext' | 'StudioEventStepRow'
  readonly 'part:studio:layer-extras-section': 'StudioLayerExtrasSection'
  readonly 'part:studio:toolbar': 'StudioToolbar'
  readonly 'part:studio:status-badge': 'StudioStatusBadge'
  readonly 'part:studio:boundary-section': 'StudioBoundarySection'
  readonly 'part:studio:member-list': 'WorkbenchMemberList'
  readonly 'part:studio:state-editor': 'StudioStateEditor'
  readonly 'part:studio:layer-kv-row': 'StudioLayerKvRow'
  readonly 'part:studio:fragment-editor': 'StudioFragmentEditor'
  readonly 'part:studio:canvas': 'StudioCanvas'
  readonly 'part:studio:event-chain-row': 'StudioEventChainRow'
  readonly 'part:studio:fragments-list': 'StudioFragmentsList'
  readonly 'part:studio:store-card': 'StudioStoreCard'
  readonly 'part:studio:outline': 'StudioOutline'
  readonly 'part:studio:part-preview': 'StudioPartPreview'
  readonly 'part:studio:column-header': 'StudioColumnHeader'
  readonly 'part:studio:palette-item': 'StudioPaletteItem'
  readonly 'part:studio:expressive-inspector': 'StudioExpressiveInspector'
  readonly 'part:studio:layout-designer':
    | 'LayoutRegionKind'
    | 'ILayoutDesignerAction'
    | 'ILayoutDesignerRegion'
    | 'ILayoutGapStep'
    | 'StudioLayoutDesigner'
  readonly 'part:studio:preset-preview': 'StudioPresetPreview'
  readonly 'part:studio:template-banner': 'StudioTemplateBanner'
  readonly 'part:studio:column-cell-config': 'StudioColumnCellConfig'
  readonly 'part:studio:source-row': 'StudioSourceRow'
  readonly 'part:studio:unit-config-panel': 'StudioUnitConfigPanel'
  readonly 'part:studio:surface-tokens': 'surfaceStep' | 'withSurfaceStep' | 'StudioSurfaceTokens'
  readonly 'part:studio:agent-map-panel': 'AgentMapPanel'
  readonly 'part:studio:derive-row': 'StudioDeriveRow'
  readonly 'part:studio:free-box-row': 'StudioFreeBoxRow'
  readonly 'part:studio:column-row': 'StudioColumnRow'
  readonly 'part:studio:layouts-list': 'StudioLayoutsList'
  readonly 'part:studio:page-settings-panel': 'StudioPageSettingsPanel'
  readonly 'part:studio:command-bar': 'WorkbenchCommandBar'
  readonly 'part:studio:release-pipeline': 'WorkbenchReleasePipeline'
  readonly 'part:studio:inspector-section': 'StudioInspectorSection'
  readonly 'part:studio:behaviour-code-panel': 'StudioBehaviourCodePanel'
}

export type IMaterialExport<K extends keyof IProjectUnitExports> = IProjectUnitExports[K]

export type IProjectEffectContextMap = {
  readonly 'toggle-advanced': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'close-dialog': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'copy-address': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'restore-version': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'create-project': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'load-copy-workspaces': {
    readonly detail: unknown
    readonly stores: {
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'copy-title-change': {
    readonly detail: unknown
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'navigate-home': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-local-depth': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'validate-proj': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'remove-member': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-theme': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-member-role': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-confirm-ship': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-palette': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-edit-role': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-rail-domain': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'create-tenant': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'enqueue-build': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-save-asset': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'close-dialog-if-ok': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-open-create': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'rename-tenant': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'select-tenant': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'rollback-env': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-link-folder': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-locale': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'close-menus': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-login': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'sync-project-governance': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-forgot': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-governance-domain': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'validate-ws': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-dialog': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'create-preset': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-data-tab': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-open-edit': {
    readonly detail: unknown
    readonly stores: {
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-menu': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-edit-grant': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-signup': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'dismiss-toast': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-editor': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'copy-text': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly navigate: {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'proj-title-change': {
    readonly detail: unknown
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-delete-asset': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'select-map-node': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'promote-env': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'set-sync-decision': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-build-log': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-tenant-menu': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-logout': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'revoke-workspace': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-governance-kind': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'invite-member': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'toggle-rail': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-open-ship': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'close-palette': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-reset': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'navigate-project-tab': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'confirm-sync-governance': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-accept-invite': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'ws-title-change': {
    readonly detail: unknown
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'auth-create-pat': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'validate-copy': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'navigate-demo': {
    readonly detail: unknown
    readonly stores: { readonly catalog: IStoreHandle<IProjectStoreState_catalog> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'copy-project': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-open-preview': {
    readonly detail: unknown
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'grant-workspace': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'create-workspace': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
}

export type IProjectEffectContext<Id extends keyof IProjectEffectContextMap> =
  IProjectEffectContextMap[Id]

export type IProjectDeriveDepsMap = {
  readonly 'workspace-wizard-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
    readonly forms: IProjectStoreState_forms
  }
  readonly 'shell-nav-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'command-palette-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'data-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'project-map-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'members-outbox-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'workspace-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'materials-integrations-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'shell-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'data-materials-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'platform-catalog-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'governance-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'project-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'project-dialogs-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'platform-admin-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'presets-audit-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'governance-editor-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
  }
  readonly 'materials-tokens-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'session-summary': { readonly session: IProjectStoreState_session }
  readonly 'home-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
    readonly forms: IProjectStoreState_forms
  }
  readonly 'builds-audit-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
