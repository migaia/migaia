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
  newProjectKind: 'app',
  newProjectThemeMode: 'hybrid',
  newProjectEntryCss: 'root.css',
  newProjectRepoUrl: '',
  newProjectCustomScript: '',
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
  createdToken: ''
}

export default defineStore({ initial: 'initialConsoleForms', scope: 'page' })
