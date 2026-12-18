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
  /** Whether the new workspace is a monorepo root whose projects are packages; fixed once created. */
  newWorkspaceMonorepo: false,
  /** Npm scope of a new monorepo workspace; empty means its id. */
  newWorkspaceScope: '',
  copySourceProject: '',
  copyTargetTenant: '',
  copyTargetWorkspace: '',
  copyTargetProject: '',
  copyTargetTitle: '',
  presetId: '',
  presetName: '',
  /** Preset the form edits; empty while it creates one. */
  presetEditing: '',
  /** Plugins chosen in the preset form. */
  presetPlugins: [] as readonly string[],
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
