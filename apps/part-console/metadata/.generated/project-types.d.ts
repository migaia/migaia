// GENERATED project types for migaia/part-console. Do not edit.
import type { IErrorRaiser, IStoreHandle } from '@migaia/part-host'

export type IProjectStoreId = 'forms' | 'session' | 'ui' | 'catalog'
export type IProjectDeriveId =
  | 'workspace-wizard-view'
  | 'shell-nav-view'
  | 'history-view'
  | 'command-palette-view'
  | 'data-view'
  | 'project-map-view'
  | 'members-outbox-view'
  | 'workspace-view'
  | 'materials-integrations-view'
  | 'invites-view'
  | 'release-gate-view'
  | 'workspace-create-view'
  | 'agent-handoff-view'
  | 'shell-view'
  | 'data-materials-view'
  | 'preset-form-view'
  | 'platform-catalog-view'
  | 'assets-view'
  | 'governance-view'
  | 'account-view'
  | 'new-project-draft'
  | 'project-view'
  | 'project-dialogs-view'
  | 'platform-admin-view'
  | 'presets-audit-view'
  | 'governance-editor-view'
  | 'policy-form-view'
  | 'confirm-view'
  | 'toolchain-choices'
  | 'materials-tokens-view'
  | 'session-summary'
  | 'wizard-config-view'
  | 'home-view'
  | 'workspace-monorepo-view'
  | 'builds-audit-view'
export type IProjectResourceId =
  | 'account'
  | 'governance'
  | 'projects'
  | 'agent'
  | 'organization'
  | 'delivery'
  | 'catalog'
export type IProjectEffectId =
  | 'toggle-advanced'
  | 'asset-delete'
  | 'close-dialog'
  | 'copy-address'
  | 'create-project'
  | 'load-copy-workspaces'
  | 'copy-title-change'
  | 'navigate-home'
  | 'project-open-manage'
  | 'set-local-depth'
  | 'gov-preview-ship'
  | 'set-theme'
  | 'set-member-role'
  | 'confirm-run'
  | 'gov-confirm-ship'
  | 'project-restore'
  | 'follow-agent'
  | 'open-palette'
  | 'open-edit-role'
  | 'toggle-rail-domain'
  | 'create-tenant'
  | 'enqueue-build'
  | 'asset-upload'
  | 'save-preset'
  | 'gov-save-asset'
  | 'close-dialog-if-ok'
  | 'gov-open-create'
  | 'preset-open-form'
  | 'rename-tenant'
  | 'select-tenant'
  | 'open-link-folder'
  | 'approval-send'
  | 'copy-token-name'
  | 'set-locale'
  | 'history-restore'
  | 'close-menus'
  | 'auth-login'
  | 'restore-workspace'
  | 'sync-project-governance'
  | 'auth-forgot'
  | 'delete-workspace'
  | 'open-governance-domain'
  | 'validate-ws'
  | 'open-dialog'
  | 'toggle-activity'
  | 'set-data-tab'
  | 'gov-open-edit'
  | 'policy-toggle'
  | 'toggle-menu'
  | 'open-edit-grant'
  | 'invite-resend'
  | 'project-archive'
  | 'auth-signup'
  | 'asset-open-delete'
  | 'account-submit'
  | 'history-save'
  | 'dismiss-toast'
  | 'open-editor'
  | 'copy-text'
  | 'project-delete'
  | 'navigate'
  | 'proj-title-change'
  | 'select-map-node'
  | 'approval-open'
  | 'open-agent-handoff'
  | 'set-sync-decision'
  | 'open-build-log'
  | 'toggle-tenant-menu'
  | 'auth-logout'
  | 'open-governance-kind'
  | 'invite-member'
  | 'toggle-rail'
  | 'gov-open-ship'
  | 'open-workspace-delete'
  | 'history-open-restore'
  | 'close-palette'
  | 'auth-reset'
  | 'gov-inspect-draft'
  | 'open-library-wizard'
  | 'gov-edit-structured-text'
  | 'navigate-project-tab'
  | 'delete-tenant'
  | 'confirm-sync-governance'
  | 'hand-to-agent'
  | 'auth-accept-invite'
  | 'ws-title-change'
  | 'preset-toggle-plugin'
  | 'auth-create-pat'
  | 'confirm-open'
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
  | 'console-file-picker'
  | 'console-theme-preview'
  | 'console-code-editor'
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
  | 'layout:drag-scale-region'
  | 'layout:drag-region'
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
export type IProjectContextId = never

export type IProjectModel_console_action_input = {
  readonly action?: string
  readonly mode?: string
  readonly rowId?: string
  readonly fieldId?: string
  readonly newProjectId?: string
}
export type IProjectModel_agent_activity_result = {
  readonly cursor: number
  readonly items: readonly unknown[]
}
export type IProjectModel_agent_focus_result = {
  readonly focus?: Readonly<Record<string, unknown>>
  readonly endpoint?: string
}
export type IProjectModel_catalog_scope_query = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
}
export type IProjectModel_new_project_submit = {
  readonly values?: Readonly<Record<string, unknown>>
}
export type IProjectModel_agent_activity_query = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly after?: number
}
export type IProjectModel_login_model = {
  readonly loginEmail: string
  readonly loginPassword: string
}
export type IProjectModel_auth_action_input = {
  readonly action?: string
}
export type IProjectModel_catalog_upload_input = {
  readonly base: string
  readonly name: string
  readonly file: Readonly<Record<string, unknown>>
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
export type IProjectModel_workspace_root = {
  readonly newProjectPackageManager: 'pnpm' | 'npm' | 'bun' | 'aube'
  readonly newProjectLinter: 'oxlint' | 'none'
  readonly newProjectFormatter: 'oxfmt' | 'bun' | 'none'
  readonly newProjectTypeChecker: 'tsc' | 'bun' | 'oxlint'
  readonly newProjectRepoUrl?: string
}
export type IProjectModel_new_workspace_submit = {
  readonly values?: Readonly<Record<string, unknown>>
}
export type IProjectModel_catalog_me_result = {
  readonly user?: Readonly<Record<string, unknown>>
  readonly tenants?: readonly unknown[]
}
export type IProjectModel_catalog_draft_version_result = {
  readonly version: number
}
export type IProjectModel_agent_focus_input = {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
  readonly address?: string
  readonly note?: string
}
export type IProjectModel_catalog_map_result = {
  readonly nodes: readonly unknown[]
  readonly edges: readonly unknown[]
}
export type IProjectModel_new_project = {
  readonly newProjectTitle: string
  readonly newProjectId: string
  readonly newProjectScope?: string
  readonly newProjectPreset?: string
  readonly newProjectPackageManager: 'pnpm' | 'npm' | 'bun' | 'aube'
  readonly newProjectLinter: 'oxlint' | 'none'
  readonly newProjectFormatter: 'oxfmt' | 'bun' | 'none'
  readonly newProjectTypeChecker: 'tsc' | 'bun' | 'oxlint'
  readonly newProjectThemeMode?: string
  readonly newProjectEntryCss?: string
  readonly newProjectRepoUrl?: string
  readonly newProjectCustomScript?: string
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
  readonly newWorkspaceMonorepo: boolean
  readonly newWorkspaceScope: string
  readonly copySourceProject: string
  readonly copyTargetTenant: string
  readonly copyTargetWorkspace: string
  readonly copyTargetProject: string
  readonly copyTargetTitle: string
  readonly presetId: string
  readonly presetName: string
  readonly presetEditing: string
  readonly presetPlugins: readonly unknown[]
  readonly newLibraryId: string
  readonly newLibraryScope: string
  readonly materialView: string
  readonly promoteFromEnv: string
  readonly promoteToEnv: string
  readonly rollbackEnv: string
  readonly tokenName: string
  readonly tokenAccess: string
  readonly createdToken: string
  readonly createdTokenId: string
  readonly profileName: unknown
  readonly newEmail: string
  readonly emailPassword: string
  readonly currentPassword: string
  readonly newPassword: string
  readonly confirmPassword: string
  readonly defaultTenant: string
  readonly accountBusy: string
  readonly accountError: string
  readonly accountErrorFor: string
}
export type IProjectStoreState_session = Record<string, unknown>
export type IProjectStoreState_ui = Record<string, unknown>
export type IProjectStoreState_catalog = Record<string, unknown>

export type IProjectStoreStateMap = {
  readonly forms: IProjectStoreState_forms
  readonly session: IProjectStoreState_session
  readonly ui: IProjectStoreState_ui
  readonly catalog: IProjectStoreState_catalog
}

export type IProjectResourceMap = {
  readonly account: {
    readonly me: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_me_result>
    readonly outbox: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly sessions: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly personalTokens: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
  }
  readonly governance: {
    readonly presets: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly presetPlugins: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly policyOptions: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_mutation_result>
    readonly governance: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly materials: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly monorepoFiles: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
  }
  readonly projects: {
    readonly projects: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly shelvedProjects: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly projectMap: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_map_result>
  }
  readonly agent: {
    readonly agentFocus: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_agent_focus_result>
    readonly pointAgent: (
      args?: IProjectModel_agent_focus_input
    ) => Promise<IProjectModel_agent_focus_result>
    readonly agentActivity: (
      args?: IProjectModel_agent_activity_query
    ) => Promise<IProjectModel_agent_activity_result>
  }
  readonly organization: {
    readonly workspaces: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly deletedWorkspaces: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly workspaceContents: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_mutation_result>
    readonly members: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly invites: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly audit: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly weekBuilds: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly weekActivity: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
  }
  readonly delivery: {
    readonly builds: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly assets: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly history: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_list_result>
    readonly upload: (
      args?: IProjectModel_catalog_upload_input
    ) => Promise<IProjectModel_catalog_mutation_result>
  }
  readonly catalog: {
    readonly mutate: (
      args?: IProjectModel_catalog_mutation_input
    ) => Promise<IProjectModel_catalog_mutation_result>
    readonly draftVersion: (
      args?: IProjectModel_catalog_scope_query
    ) => Promise<IProjectModel_catalog_draft_version_result>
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
  readonly 'derive:history-view': 'computeHistoryView'
  readonly 'derive:command-palette-view': 'computeCommandPaletteView'
  readonly 'derive:data-view': 'computeDataView'
  readonly 'derive:project-map-view': 'computeProjectMapView'
  readonly 'derive:members-outbox-view': 'computeMembersOutboxView'
  readonly 'derive:workspace-view': 'computeWorkspaceView'
  readonly 'derive:materials-integrations-view': 'computeMaterialsIntegrationsView'
  readonly 'derive:invites-view': 'computeInvitesView'
  readonly 'derive:release-gate-view': 'computeReleaseGateView'
  readonly 'derive:workspace-create-view': 'computeWorkspaceCreateView'
  readonly 'derive:agent-handoff-view': 'computeAgentHandoffView'
  readonly 'derive:shell-view': 'computeShellView'
  readonly 'derive:data-materials-view': 'computeDataMaterialsView'
  readonly 'derive:preset-form-view': 'computePresetFormView'
  readonly 'derive:platform-catalog-view': 'computePlatformCatalogView'
  readonly 'derive:assets-view': 'computeAssetsView'
  readonly 'derive:governance-view': 'computeGovernanceView'
  readonly 'derive:account-view': 'computeAccountView'
  readonly 'derive:new-project-draft': 'computeNewProjectDraft'
  readonly 'derive:project-view': 'computeProjectView'
  readonly 'derive:project-dialogs-view': 'computeProjectDialogsView'
  readonly 'derive:platform-admin-view': 'computePlatformAdminView'
  readonly 'derive:presets-audit-view': 'computePresetsAuditView'
  readonly 'derive:governance-editor-view': 'computeGovernanceEditorView'
  readonly 'derive:policy-form-view': 'computePolicyFormView'
  readonly 'derive:confirm-view': 'computeConfirmView'
  readonly 'derive:toolchain-choices': 'computeToolchainChoices'
  readonly 'derive:materials-tokens-view': 'computeMaterialsTokensView'
  readonly 'derive:session-summary': 'computeSessionSummary'
  readonly 'derive:wizard-config-view': 'computeWizardConfigView'
  readonly 'derive:home-view': 'computeHomeView'
  readonly 'derive:workspace-monorepo-view': 'computeWorkspaceMonorepoView'
  readonly 'derive:builds-audit-view': 'computeBuildsAuditView'
  readonly 'resource:account': 'fetchMe' | 'fetchOutbox' | 'fetchSessions' | 'fetchPersonalTokens'
  readonly 'resource:governance':
    | 'fetchPresets'
    | 'fetchPresetPlugins'
    | 'fetchPolicyOptions'
    | 'fetchGovernanceAssets'
    | 'fetchOrgSummary'
    | 'fetchMaterials'
    | 'fetchMonorepoFiles'
    | 'fetchPlatformIntegrations'
  readonly 'resource:projects':
    | 'fetchProjects'
    | 'fetchShelvedProjects'
    | 'fetchProjectMap'
    | 'fetchMapNode'
    | 'fetchMaterialCenter'
    | 'fetchProjectIntegrations'
    | 'fetchDevSessions'
  readonly 'resource:agent': 'fetchAgentFocus' | 'pointProjectAgent' | 'fetchAgentActivity'
  readonly 'resource:organization':
    | 'fetchWorkspaces'
    | 'fetchDeletedWorkspaces'
    | 'fetchWorkspaceContents'
    | 'isWorkspaceMissing'
    | 'fetchMembers'
    | 'fetchInvites'
    | 'fetchAudit'
    | 'fetchWeekBuilds'
    | 'fetchWeekActivity'
  readonly 'resource:delivery': 'fetchBuilds' | 'fetchAssets' | 'fetchHistory' | 'uploadAssetFile'
  readonly 'resource:catalog': 'runCatalogMutation' | 'runCatalogLogout' | 'fetchDraftVersion'
  readonly 'effect:toggle-advanced': 'runToggleAdvanced'
  readonly 'effect:asset-delete': 'runAssetDelete'
  readonly 'effect:close-dialog': 'runCloseDialog'
  readonly 'effect:copy-address': 'runCopyAddress'
  readonly 'effect:create-project': 'runCreateProject'
  readonly 'effect:load-copy-workspaces': 'runLoadCopyWorkspaces'
  readonly 'effect:copy-title-change': 'runCopyTitleChange'
  readonly 'effect:navigate-home': 'runNavigateHome'
  readonly 'effect:project-open-manage': 'runProjectOpenManage'
  readonly 'effect:set-local-depth': 'runSetLocalDepth'
  readonly 'effect:gov-preview-ship': 'runGovPreviewShip'
  readonly 'effect:set-theme': 'runSetTheme'
  readonly 'effect:set-member-role': 'runSetMemberRole'
  readonly 'effect:confirm-run': 'runConfirmRun'
  readonly 'effect:gov-confirm-ship': 'runGovConfirmShip'
  readonly 'effect:project-restore': 'runProjectRestore'
  readonly 'effect:follow-agent': 'runFollowAgent'
  readonly 'effect:open-palette': 'runOpenPalette'
  readonly 'effect:open-edit-role': 'runOpenEditRole'
  readonly 'effect:toggle-rail-domain': 'runToggleRailDomain'
  readonly 'effect:create-tenant': 'runCreateTenant'
  readonly 'effect:enqueue-build': 'runEnqueueBuild'
  readonly 'effect:asset-upload': 'projectAssetsBase' | 'runAssetUpload'
  readonly 'effect:save-preset': 'runSavePreset'
  readonly 'effect:gov-save-asset': 'runGovSaveAsset'
  readonly 'effect:close-dialog-if-ok': 'runCloseDialogIfOk'
  readonly 'effect:gov-open-create': 'runGovOpenCreate'
  readonly 'effect:preset-open-form': 'runPresetOpenForm'
  readonly 'effect:rename-tenant': 'runRenameTenant'
  readonly 'effect:select-tenant': 'runSelectTenant'
  readonly 'effect:open-link-folder': 'runOpenLinkFolder'
  readonly 'effect:approval-send': 'runApprovalSend'
  readonly 'effect:copy-token-name': 'runCopyTokenName'
  readonly 'effect:set-locale': 'runSetLocale'
  readonly 'effect:history-restore': 'runHistoryRestore'
  readonly 'effect:close-menus': 'runCloseMenus'
  readonly 'effect:auth-login': 'runAuthLogin'
  readonly 'effect:restore-workspace': 'runRestoreWorkspace'
  readonly 'effect:sync-project-governance': 'runSyncProjectGovernance'
  readonly 'effect:auth-forgot': 'runAuthForgot'
  readonly 'effect:delete-workspace': 'runDeleteWorkspace'
  readonly 'effect:open-governance-domain': 'runOpenGovernanceDomain'
  readonly 'effect:validate-ws': 'runValidateWs'
  readonly 'effect:open-dialog': 'runOpenDialog'
  readonly 'effect:toggle-activity': 'runToggleActivity'
  readonly 'effect:set-data-tab': 'runSetDataTab'
  readonly 'effect:gov-open-edit': 'runGovOpenEdit'
  readonly 'effect:policy-toggle': 'runPolicyToggle'
  readonly 'effect:toggle-menu': 'runToggleMenu'
  readonly 'effect:open-edit-grant': 'runOpenEditGrant'
  readonly 'effect:invite-resend': 'runInviteResend'
  readonly 'effect:project-archive': 'runProjectArchive'
  readonly 'effect:auth-signup': 'runAuthSignup'
  readonly 'effect:asset-open-delete': 'runAssetOpenDelete'
  readonly 'effect:account-submit': 'runAccountSubmit'
  readonly 'effect:history-save': 'runHistorySave'
  readonly 'effect:dismiss-toast': 'runDismissToast'
  readonly 'effect:open-editor': 'runOpenEditor'
  readonly 'effect:copy-text': 'runCopyText'
  readonly 'effect:project-delete': 'runProjectDelete'
  readonly 'effect:navigate': 'runNavigate'
  readonly 'effect:proj-title-change': 'runProjTitleChange'
  readonly 'effect:select-map-node': 'runSelectMapNode'
  readonly 'effect:approval-open': 'runApprovalOpen'
  readonly 'effect:open-agent-handoff': 'runOpenAgentHandoff'
  readonly 'effect:set-sync-decision': 'runSetSyncDecision'
  readonly 'effect:open-build-log': 'runOpenBuildLog'
  readonly 'effect:toggle-tenant-menu': 'runToggleTenantMenu'
  readonly 'effect:auth-logout': 'runAuthLogout'
  readonly 'effect:open-governance-kind': 'runOpenGovernanceKind'
  readonly 'effect:invite-member': 'runInviteMember'
  readonly 'effect:toggle-rail': 'runToggleRail'
  readonly 'effect:gov-open-ship': 'runGovOpenShip'
  readonly 'effect:open-workspace-delete': 'runOpenWorkspaceDelete'
  readonly 'effect:history-open-restore': 'runHistoryOpenRestore'
  readonly 'effect:close-palette': 'runClosePalette'
  readonly 'effect:auth-reset': 'runAuthReset'
  readonly 'effect:gov-inspect-draft': 'runGovInspectDraft'
  readonly 'effect:open-library-wizard': 'runOpenLibraryWizard'
  readonly 'effect:gov-edit-structured-text': 'runGovEditStructuredText'
  readonly 'effect:navigate-project-tab': 'runNavigateProjectTab'
  readonly 'effect:delete-tenant': 'runDeleteTenant'
  readonly 'effect:confirm-sync-governance': 'runConfirmSyncGovernance'
  readonly 'effect:hand-to-agent': 'runHandToAgent'
  readonly 'effect:auth-accept-invite': 'runAuthAcceptInvite'
  readonly 'effect:ws-title-change': 'runWsTitleChange'
  readonly 'effect:preset-toggle-plugin': 'runPresetTogglePlugin'
  readonly 'effect:auth-create-pat': 'runAuthCreatePat'
  readonly 'effect:confirm-open': 'runConfirmOpen'
  readonly 'effect:validate-copy': 'runValidateCopy'
  readonly 'effect:navigate-demo': 'runNavigateDemo'
  readonly 'effect:copy-project': 'runCopyProject'
  readonly 'effect:gov-open-preview': 'runGovOpenPreview'
  readonly 'effect:grant-workspace': 'runGrantWorkspace'
  readonly 'effect:create-workspace': 'runCreateWorkspace'
  readonly 'model:console-action-input': never
  readonly 'model:agent-activity-result': never
  readonly 'model:agent-focus-result': never
  readonly 'model:catalog-scope-query': never
  readonly 'model:new-project-submit': never
  readonly 'model:agent-activity-query': never
  readonly 'model:login-model': never
  readonly 'model:auth-action-input': never
  readonly 'model:catalog-upload-input': never
  readonly 'model:catalog-mutation-result': never
  readonly 'model:catalog-mutation-input': never
  readonly 'model:catalog-list-result': never
  readonly 'model:workspace-root': never
  readonly 'model:new-workspace-submit': never
  readonly 'model:catalog-me-result': never
  readonly 'model:catalog-draft-version-result': never
  readonly 'model:agent-focus-input': never
  readonly 'model:catalog-map-result': never
  readonly 'model:new-project': never
  readonly 'model:action-result': never
  readonly 'helper:map-inspector': 'buildMapInspector'
  readonly 'helper:policy-blockers': 'blockersOf' | 'blockerText' | 'blockerPolicy' | 'blockersLine'
  readonly 'helper:error-messages': 'ServiceCode' | 'localizeCatalogError'
  readonly 'helper:gov-field-labels': 'govFieldLabel'
  readonly 'helper:reader-keys': 'TENANT_READER_KEYS' | 'PROFILE_READER_KEYS'
  readonly 'helper:map-graph': 'parseProjectGraphWithMeta' | 'parseProjectGraph'
  readonly 'helper:client-sync-fetch': 'checkWorkspace' | 'refreshProjectScope'
  readonly 'helper:auth-utils':
    | 'EMAIL_PATTERN'
    | 'acquireAuthLock'
    | 'releaseAuthLock'
    | 'hydrateUserPreferences'
    | 'signedInTarget'
    | 'enterSignedIn'
  readonly 'helper:client-title': 'parseConsoleRoute' | 'resolveConsoleDocumentTitle'
  readonly 'helper:gov-contract-rows': 'contractRowsOf'
  readonly 'helper:wizard-config':
    | 'INITIAL_ALIAS_ROWS'
    | 'rowsOf'
    | 'nextRowKey'
    | 'toolchainPayload'
  readonly 'helper:gov-permission': 'canWriteTenant'
  readonly 'helper:gov-json-draft':
    | 'isJsonMaterialKind'
    | 'jsonDraftTemplate'
    | 'readJsonDraft'
    | 'jsonCellValue'
    | 'listCellText'
    | 'withJsonField'
    | 'jsonSourceWithId'
  readonly 'helper:gov-records': 'collectGovernanceRecords'
  readonly 'helper:staged-build': 'stagedBuildOf'
  readonly 'helper:gov-overrides': 'collectGovernanceOverrides'
  readonly 'helper:matrix-targets': 'matrixTargets'
  readonly 'helper:shell-nav-helpers': 'buildDomainNavItems'
  readonly 'helper:project-manifest': 'buildProjectManifestPreview' | 'draftPackageName'
  readonly 'helper:confirm-delivery': 'deliveryRequest'
  readonly 'helper:map-relations': 'buildMapRelations'
  readonly 'helper:audit-verbs': 'resolveAuditVerbKey' | 'isActivityEntry'
  readonly 'helper:data-rows': 'resolveMaterialDisplay' | 'projectMapRows'
  readonly 'helper:dialog-send': 'sendInDialog'
  readonly 'helper:link-token': 'linkTokenOf' | 'RESET_PAGE'
  readonly 'helper:request-session': 'isSessionLoss' | 'redirectOnExpiredSession'
  readonly 'helper:nav':
    | 'CONSOLE_NAVIGATE_EVENT'
    | 'SLUG_PATTERN'
    | 'navigateTo'
    | 'saveLastTenant'
    | 'readLastTenant'
    | 'accountTenant'
    | 'deriveSlugFromTitle'
  readonly 'helper:client-sync-route':
    | 'IConsoleSyncFetchers'
    | 'IConsoleSyncReader'
    | 'IConsoleSyncStore'
    | 'runConsoleRouteSync'
  readonly 'helper:wizard-workspace': 'routeWorkspaceOf' | 'openWorkspaceMonorepo'
  readonly 'helper:confirm-kind': 'ConfirmKind' | 'isConfirmKind'
  readonly 'helper:scope-nav': 'buildScopeNav' | 'shownMaterialsPath'
  readonly 'helper:theme-example': 'themeModeOf' | 'buildThemeExample'
  readonly 'helper:project-chrome': 'buildProjectTabs' | 'buildLinkPreview'
  readonly 'helper:project-manage': 'sendManaged'
  readonly 'helper:audit-format': 'formatAuditSentence' | 'auditActivityItem'
  readonly 'helper:wizard-rows':
    | 'NPM_SCOPE_PATTERN'
    | 'aliasRowErrors'
    | 'registryRowErrors'
    | 'gitRowErrors'
  readonly 'helper:preset-plugins': 'pluginGroupsOf' | 'pluginText' | 'pluginLine' | 'withPlugin'
  readonly 'helper:workspace-rows':
    | 'buildWorkspaceRows'
    | 'buildDeletedWorkspaceRows'
    | 'workspaceHoldings'
    | 'workspaceKeepText'
  readonly 'helper:map-contract': 'sanitizeLocationPath' | 'buildContractRows'
  readonly 'helper:gov-text-edit': 'GovEditTable' | 'govTextPath' | 'withMetaText'
  readonly 'helper:part-props': 'buildAuthInputProps' | 'buildFileInputProps'
  readonly 'helper:gov-target': 'govTarget'
  readonly 'helper:draft-version': 'sendVersioned'
  readonly 'helper:shell-crumbs': 'buildShellCrumbs'
  readonly 'helper:create-page-reset': 'resetCreatePage'
  readonly 'helper:format':
    | 'bcp47Locale'
    | 'formatDateTime'
    | 'formatRelativeTime'
    | 'shortBuildToken'
    | 'formatNumber'
    | 'formatBytes'
  readonly 'helper:plugin-checklist': 'groupTitle' | 'checkItem'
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
  readonly 'helper:request-list':
    | 'unwrapArrayField'
    | 'fetchAllPages'
    | 'listInTenant'
    | 'listOfProject'
  readonly 'helper:confirm-account': 'accountRevokeRequest'
  readonly 'helper:action-btn-props': 'buildActionBtnAttrs'
  readonly 'helper:token-labels': 'tokenDisplayLabel'
  readonly 'helper:gov-structured': 'buildGovStructuredModel'
  readonly 'helper:theme-palette': 'themePalette'
  readonly 'helper:project-shelf': 'ProjectShelf'
  readonly 'helper:map-inspector-fields': 'resolveNodeLocation' | 'buildMapDepthOptions'
  readonly 'helper:scope-paths': 'presetScopePath' | 'scopePagePath' | 'kindPagePath'
  readonly 'helper:scaffold-payload': 'scaffoldPayload' | 'monorepoPayload'
  readonly 'helper:account-rules': 'passwordLengthError' | 'deviceName' | 'accountUser'
  readonly 'helper:error-keys-account': 'ACCOUNT_ERROR_KEYS'
  readonly 'helper:map-filter': 'filterUnusedParts'
  readonly 'helper:request-send': 'sendRequest' | 'postCommand' | 'readJson'
  readonly 'helper:shell-tenant-nav': 'buildTenantPages'
  readonly 'helper:error-keys-project': 'PROJECT_ERROR_KEYS'
  readonly 'helper:gov-labels': 'channelLabel' | 'channelSuffix' | 'govScopeLabel' | 'govKindLabel'
  readonly 'helper:request-place': 'routeCoords' | 'placeOf' | 'placePath' | 'projectPath'
  readonly 'helper:confirm-action': 'confirmRequest'
  readonly 'helper:org-summary':
    | 'buildOrgMatrix'
    | 'WEEK_BUILDS_PAGE'
    | 'weekBuildsStat'
    | 'weekActivityStat'
  readonly 'helper:action-utils':
    | 'writeField'
    | 'failAction'
    | 'succeedAction'
    | 'focusFieldById'
    | 'routeCoordsFromLocation'
    | 'projectCoords'
    | 'workspaceCommandPath'
    | 'parseCustomScripts'
    | 'bumpSemver'
  readonly 'helper:account-actions': 'AccountAction' | 'isAccountAction' | 'accountRequest'
  readonly 'helper:shell-parse': 'parseMe' | 'resolveTenantLabel' | 'leafCrumb'
  readonly 'helper:request-keys': 'IDEMPOTENT_COMMANDS'
  readonly 'helper:agent-handoff': 'agentPlace'
  readonly 'messages:console': 'consoleMessages' | 'tConsole'
  readonly 'layout:auth-stage': never
  readonly 'theme:tianshu': never
  readonly 'part:console-auth-field': 'ConsoleAuthField'
  readonly 'part:status-pill': 'StatusPill'
  readonly 'part:console-mini-map': 'ConsoleMiniMap'
  readonly 'part:console-form-box': 'ConsoleFormBox'
  readonly 'part:console-action-btn': 'ConsoleActionBtn'
  readonly 'part:console-file-picker': 'ConsoleFilePicker'
  readonly 'part:console-theme-preview': 'ConsoleThemePreview'
  readonly 'part:console-code-editor': 'ConsoleCodeEditor'
  readonly 'style:shadcn:system-preferences': never
  readonly 'style:shadcn:side-panel': never
  readonly 'style:shadcn:alert': never
  readonly 'style:shadcn:preset-card': never
  readonly 'style:shadcn:header-bar': never
  readonly 'style:shadcn:token-swatch': never
  readonly 'style:shadcn:page-links': never
  readonly 'style:shadcn:check-item': never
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
  readonly 'part:layout:drag-scale-region': 'LayoutDragScaleRegion'
  readonly 'part:layout:drag-region': 'LayoutDragRegion'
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
  readonly 'asset-delete': {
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
  readonly 'create-project': {
    readonly detail: IProjectModel_new_project_submit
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
  readonly 'project-open-manage': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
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
  readonly 'gov-preview-ship': {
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
  readonly 'confirm-run': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly governance: IProjectResourceMap['governance']
    }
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
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly governance: IProjectResourceMap['governance']
    }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'project-restore': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'follow-agent': {
    readonly detail: unknown
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly session: IStoreHandle<IProjectStoreState_session>
    }
    readonly resources: { readonly agent: IProjectResourceMap['agent'] }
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
      readonly ui: IStoreHandle<IProjectStoreState_ui>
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
  readonly 'asset-upload': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly delivery: IProjectResourceMap['delivery'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'save-preset': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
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
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly governance: IProjectResourceMap['governance']
    }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'close-dialog-if-ok': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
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
  readonly 'preset-open-form': {
    readonly detail: unknown
    readonly stores: {
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
    }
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
  readonly 'approval-send': {
    readonly detail: IProjectModel_console_action_input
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
  readonly 'copy-token-name': {
    readonly detail: unknown
    readonly stores: {}
    readonly resources: {}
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
  readonly 'history-restore': {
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
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly account: IProjectResourceMap['account']
    }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'restore-workspace': {
    readonly detail: IProjectModel_console_action_input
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
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly projects: IProjectResourceMap['projects']
    }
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
  readonly 'delete-workspace': {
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
  readonly 'toggle-activity': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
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
  readonly 'policy-toggle': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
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
  readonly 'invite-resend': {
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
  readonly 'project-archive': {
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
  readonly 'auth-signup': {
    readonly detail: IProjectModel_auth_action_input
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'asset-open-delete': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'account-submit': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: { readonly catalog: IProjectResourceMap['catalog'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'history-save': {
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
  readonly 'project-delete': {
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
    readonly stores: {}
    readonly resources: {}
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
  readonly 'approval-open': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'open-agent-handoff': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly agent: IProjectResourceMap['agent'] }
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
      readonly ui: IStoreHandle<IProjectStoreState_ui>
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
  readonly 'open-workspace-delete': {
    readonly detail: IProjectModel_console_action_input
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
    }
    readonly resources: { readonly organization: IProjectResourceMap['organization'] }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'history-open-restore': {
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
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly account: IProjectResourceMap['account']
    }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'gov-inspect-draft': {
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
  readonly 'open-library-wizard': {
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
  readonly 'gov-edit-structured-text': {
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
  readonly 'navigate-project-tab': {
    readonly detail: unknown
    readonly stores: { readonly session: IStoreHandle<IProjectStoreState_session> }
    readonly resources: {}
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'delete-tenant': {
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
  readonly 'confirm-sync-governance': {
    readonly detail: unknown
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
    }
    readonly resources: {
      readonly catalog: IProjectResourceMap['catalog']
      readonly projects: IProjectResourceMap['projects']
    }
    readonly features?: {}
    readonly raise: IErrorRaiser<string>
    readonly signal?: AbortSignal
  }
  readonly 'hand-to-agent': {
    readonly detail: unknown
    readonly stores: {
      readonly ui: IStoreHandle<IProjectStoreState_ui>
      readonly session: IStoreHandle<IProjectStoreState_session>
    }
    readonly resources: { readonly agent: IProjectResourceMap['agent'] }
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
  readonly 'preset-toggle-plugin': {
    readonly detail: unknown
    readonly stores: {
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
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
  readonly 'confirm-open': {
    readonly detail: unknown
    readonly stores: { readonly ui: IStoreHandle<IProjectStoreState_ui> }
    readonly resources: {}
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
      readonly catalog: IStoreHandle<IProjectStoreState_catalog>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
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
    readonly detail: IProjectModel_new_workspace_submit
    readonly stores: {
      readonly session: IStoreHandle<IProjectStoreState_session>
      readonly forms: IStoreHandle<IProjectStoreState_forms>
      readonly ui: IStoreHandle<IProjectStoreState_ui>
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
  }
  readonly 'shell-nav-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'history-view': {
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
  readonly 'invites-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'release-gate-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'workspace-create-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly forms: IProjectStoreState_forms
  }
  readonly 'agent-handoff-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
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
  readonly 'preset-form-view': {
    readonly session: IProjectStoreState_session
    readonly forms: IProjectStoreState_forms
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'platform-catalog-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'assets-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'governance-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'account-view': {
    readonly session: IProjectStoreState_session
    readonly forms: IProjectStoreState_forms
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'new-project-draft': {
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
  readonly 'policy-form-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'confirm-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly forms: IProjectStoreState_forms
  }
  readonly 'toolchain-choices': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly forms: IProjectStoreState_forms
  }
  readonly 'materials-tokens-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
  }
  readonly 'session-summary': { readonly session: IProjectStoreState_session }
  readonly 'wizard-config-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
  }
  readonly 'home-view': {
    readonly session: IProjectStoreState_session
    readonly catalog: IProjectStoreState_catalog
    readonly forms: IProjectStoreState_forms
  }
  readonly 'workspace-monorepo-view': { readonly catalog: IProjectStoreState_catalog }
  readonly 'builds-audit-view': {
    readonly session: IProjectStoreState_session
    readonly ui: IProjectStoreState_ui
    readonly catalog: IProjectStoreState_catalog
  }
}

export type IProjectDeriveDeps<Id extends keyof IProjectDeriveDepsMap> = IProjectDeriveDepsMap[Id]
