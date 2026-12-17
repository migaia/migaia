import { defineStore } from '@migaia/part-host'

/** Initial tenant, member, workspace, project, copy, preset, library, and delivery form state. */
export const initialConsoleForms = {
  newTenantName: '',
  renameTenantName: '',
  inviteEmail: '',
  inviteRole: 'member',
  inviteRows: [{ id: 'invite-1', email: '', role: 'member' }],
  newWorkspaceId: '',
  newWorkspaceTitle: '',
  newProjectId: '',
  newProjectTitle: '',
  newProjectScope: '',
  newProjectPreset: 'nova-zinc',
  newProjectThemeMode: 'hybrid',
  newProjectEntryCss: 'root.css',
  newProjectRepoUrl: '',
  newProjectCustomScript: '',
  /** Workspace the wizard creates the project in; empty picks the default, `__new__` a new one. */
  newProjectWorkspace: '',
  /** Name and identifier of the workspace the wizard creates with the project. */
  newProjectWorkspaceTitle: '',
  newProjectWorkspaceId: '',
  /** Package manager pinned in the new project's `package.json`. */
  newProjectPackageManager: 'pnpm',
  /** Whether the new project lints with oxlint and formats with oxfmt. */
  newProjectLint: true,
  newProjectFormat: true,
  /** One `tsconfig.json` path alias of the new project: pattern and target; empty for none. */
  newProjectAliasPattern: '',
  newProjectAliasTarget: '',
  projectIdError: '',
  copySourceProject: '',
  copyTargetTenant: '',
  copyTargetWorkspace: '',
  copyTargetProject: '',
  copyTargetTitle: '',
  presetId: '',
  presetName: '',
  presetStyle: 'radix-nova',
  presetBaseColor: 'zinc',
  presetRadius: '0.5rem',
  presetFields: [{ id: 'token-1', key: 'radius', value: '0.5rem' }],
  newLibraryId: '',
  newLibraryScope: 'tenant',
  materialView: 'browser',
  promoteFromEnv: 'staging',
  promoteToEnv: 'prod',
  rollbackEnv: 'prod',
  tokenName: '',
  /** Access of the next personal token: `read` or `write`. */
  tokenAccess: 'read',
  /** Secret of the token just issued; the service returns it once and the profile page shows it. */
  createdToken: '',
  /** Id of the token whose secret `createdToken` holds; revoking that token hides the secret. */
  createdTokenId: '',
  /** Edited display name; `null` until the user types, so the field shows the saved name. */
  profileName: null as string | null,
  /** New sign-in email of a pending email change. */
  newEmail: '',
  /** Current password proving an email change. */
  emailPassword: '',
  /** Current password proving a password change. */
  currentPassword: '',
  /** New password. */
  newPassword: '',
  /** New password typed again. */
  confirmPassword: '',
  /** Chosen default organization; empty shows the saved one. */
  defaultTenant: '',
  /** Account form being sent (an `AccountAction`), empty when none; disables its button. */
  accountBusy: '',
  /** Refusal of the last account form sent, shown inside that form; empty when none. */
  accountError: '',
  /** Account form (`AccountAction`) `accountError` belongs to. */
  accountErrorFor: ''
}

export default defineStore({ initial: 'initialConsoleForms', scope: 'page' })
