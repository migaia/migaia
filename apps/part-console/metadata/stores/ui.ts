/** App-scoped UI interaction store replacing all legacy component `useState` hooks. */
import { defineStore } from '@migaia/part-host'
import {
  INITIAL_ALIAS_ROWS,
  type IAliasRow,
  type IGitRow,
  type IRegistryRow
} from '../helpers/wizard-config.ts'

/** Initial UI state for shell menus, dialogs, list filters, and 3D graph inspector. */
export const initialUi = {
  menuOpen: false,
  tenantMenuOpen: false,
  paletteOpen: false,
  paletteQuery: '',
  dismissedToast: '',
  createTenantOpen: false,
  editRoleOpen: false,
  editGrantOpen: false,
  selectedMemberId: '',
  selectedMemberName: '',
  selectedMemberRole: 'member',
  grantWorkspaceId: '',
  grantAccess: 'write',
  /**
   * Package kind picked in the new-project wizard (`app` or `library`). Kept here, not in the
   * page-scoped form store, so the materials page can open the workspace wizard as a library.
   */
  newProjectKind: 'app',
  createProjStep: 1,
  /** Step of the new-workspace page: 1 basics, then 2 toolchain and 3 repository for a monorepo. */
  createWsStep: 1,
  /** Error under the npm scope field of the new-workspace page. */
  dialogScopeError: '',
  /** Path-alias rows of the new-project wizard (`IAliasRow`), edited with store patches. */
  wizardAliases: INITIAL_ALIAS_ROWS as readonly IAliasRow[],
  /** Package-registry rows of the new-project wizard (`IRegistryRow`). */
  wizardRegistries: [] as readonly IRegistryRow[],
  /** Git-setting rows of the new-project wizard (`IGitRow`). */
  wizardGitConfig: [] as readonly IGitRow[],
  wizardAdvancedOpen: false,
  copyProjOpen: false,
  buildLogOpen: false,
  buildLogTitle: '',
  buildLogText: '',
  /** Shared confirm dialog: open flag, `ConfirmKind`, target id/name/scope, busy flag and refusal. */
  confirmOpen: false,
  confirmKind: '',
  confirmTarget: '',
  confirmName: '',
  confirmScope: '',
  confirmBusy: false,
  confirmError: '',
  saveVersionOpen: false,
  /** Approval dialog: what it is for (`request`, `approve` or `reject`), its note and state. */
  approvalOpen: false,
  approvalMode: 'request',
  approvalNote: '',
  approvalError: '',
  approvalBusy: false,
  uploadAssetOpen: false,
  inviteMemberOpen: false,
  /** Shared form-dialog state: busy while a dialog sends, and its refusal shown inside it. */
  dialogBusy: false,
  dialogError: '',
  /** Problem with the invite email, shown on its field. */
  inviteEmailError: '',
  /** True while an invite resend is in flight; one resend at a time. */
  inviteResending: false,
  createPresetOpen: false,
  dangerConfirmOpen: false,
  advancedSlugOpen: false,
  slugTouched: false,
  dialogNameError: '',
  dialogSlugError: '',
  /** Copy dialog: why the target organization cannot take the copy (it has no workspace). */
  dialogWorkspaceError: '',
  searchQuery: '',
  statusFilter: 'all',
  roleFilter: 'all',
  scopeFilter: 'all',
  dataTab: 'resources',
  selectedBuildId: '',
  versionNameDraft: '',
  /** Optional description typed in the save-version dialog. */
  versionNoteDraft: '',
  /** Error under the version name field. */
  versionNameError: '',
  /** Service failure shown inside the open history dialog. */
  historyDialogError: '',
  /** True while a named version is being saved. */
  historySaving: false,
  /** Version reference the restore dialog is about. */
  historyRestoreRef: '',
  /** Name of that version, shown in the restore dialog. */
  historyRestoreName: '',
  /** Whether the restore confirmation dialog is open. */
  historyRestoreOpen: false,
  /** True while a restore request runs. */
  historyRestoring: false,
  assetNameDraft: '',
  /** File chosen in the upload dialog (a browser `File`), or `null` before one is chosen. */
  assetFile: null as unknown,
  /** Error under the file picker: no file chosen. */
  assetFileError: '',
  /** Service failure shown inside the open asset dialog. */
  assetDialogError: '',
  /** True while an upload request runs; disables the submit button. */
  assetUploading: false,
  /** Content hash of the asset the delete dialog is about. */
  assetDeleteId: '',
  /** Name of that asset, shown in the delete dialog. */
  assetDeleteName: '',
  /** Draft files still using that asset, after the service refused the plain delete; 0 before. */
  assetDeleteUsages: 0,
  /** Whether the delete confirmation dialog is open. */
  assetDeleteOpen: false,
  /** True while a delete request runs. */
  assetDeleting: false,
  /** Organization name typed in the delete-organization dialog. */
  tenantDeleteName: '',
  /** True while the delete dialog of a workspace is open. */
  workspaceDeleteOpen: false,
  /** Workspace the dialog is about. */
  workspaceDeleteId: '',
  /** What that workspace holds, as `{ id, label, count }` rows; empty until counted. */
  /** How long the workspace can be restored after the delete, as shown in the dialog. */
  workspaceDeleteKeep: '',
  workspaceDeleteContents: [] as readonly unknown[],
  /** Workspace id typed to confirm the delete. */
  workspaceDeleteConfirm: '',
  /** Field error of that typed id. */
  workspaceDeleteConfirmError: '',
  /** Failure shown inside the dialog. */
  workspaceDeleteError: '',
  /** True while the delete request runs. */
  workspaceDeleting: false,
  /** Field error of the typed organization name. */
  tenantDeleteNameError: '',
  /** Failure of the delete shown inside its dialog. */
  tenantDeleteError: '',
  /** True while the delete-organization request runs. */
  tenantDeleting: false,
  /** Project the manage dialog acts on. */
  projectManageId: '',
  /** Title of that project, shown in the dialog. */
  projectManageTitle: '',
  /** True while the project manage dialog is open. */
  projectManageOpen: false,
  /** True while an archive or delete request of the dialog runs. */
  projectManageBusy: false,
  /** Failure shown inside the manage dialog. */
  projectManageError: '',
  /** Project id typed to confirm the delete. */
  projectDeleteConfirm: '',
  /** Field error of that typed id. */
  projectDeleteConfirmError: '',
  copiedAssetHash: '',
  selectedNodeId: '',
  hoveredNodeId: '',
  /** Whether the map panel shows the hand-over to the agent. */
  agentPanelOpen: false,
  /** What the person asks the agent to do with the selected item. */
  agentNote: '',
  agentBusy: false,
  /** Why the last hand-over was refused. */
  agentError: '',
  /** Address the agent is assigned to, and when; empty and 0 without an assignment. */
  agentFocusAddress: '',
  agentFocusTs: 0,
  /** Feed position of the last agent call read. */
  agentCursor: 0,
  /** Agent calls since the hand-over (`IAgentCall`), newest first. */
  agentActivity: [] as readonly unknown[],
  /** Address an agent connects to. */
  agentEndpoint: '',
  mapSearch: '',
  mapKindFilter: 'all',
  mapShowUnused: false,
  localGraphDepth: 0,
  pointerX: 0,
  pointerY: 0,
  railCollapsed: false,
  /** True while the overview's recent-activity rail is folded down to its nodes. */
  activityCollapsed: false,
  tenantQuery: '',
  /** Group of materials shown; empty for all until one is chosen. */
  assetDomain: '',
  assetKindFilter: 'all',
  assetSearch: '',
  expandedRailDomain: '',
  linkLocalOpen: false,
  linkLocalDir: '.',
  linkLocalMetaDir: './metadata',
  linkLocalFormat: 'ts',
  linkCommandText: '',
  /** Why the link dialog got no one-time code; empty when it got one or has not asked. */
  linkCodeError: '',
  govEditorOpen: false,
  govPreviewOpen: false,
  govShipOpen: false,
  govEditMode: 'create',
  govDraftId: '',
  govDraftName: '',
  govDraftKind: 'theme',
  govDraftVersion: '0.1.0',
  govDraftSpec: '',
  govDraftMeta: {} as Readonly<Record<string, unknown>>,
  govDraftMetaError: '',
  govListDraft: { field: '', text: '' },
  govShipBump: 'patch',
  govShipChannel: 'staging',
  govShipChangelog: '',
  govShipDiff: '',
  govShipSummary: '',
  govDetailTab: 'structured',
  govActiveAssetKey: '',
  govActiveAssetScope: 'org',
  govActiveAssetName: '',
  govActiveAssetMeta: '',
  govActiveAssetSpec: '',
  syncConflictOpen: false,
  syncConflicts: [] as readonly Record<string, unknown>[],
  syncLockedVersions: [] as readonly string[],
  syncDecisions: {} as Readonly<Record<string, 'accept' | 'skip'>>
}

export default defineStore({ initial: 'initialUi', scope: 'app' })
