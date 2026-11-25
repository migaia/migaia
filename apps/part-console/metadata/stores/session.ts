import { defineStore } from '@migaia/part-host'

/** Initial console session, layout/view toggles, & authentication form state (PF1-PF3, PF9). */
export const initialSession = {
  userId: '',
  displayName: '',
  email: '',
  activeTenant: '',
  activeWorkspace: '',
  activeProject: '',
  locale: 'zh',
  layoutMode: 'grid',
  gridColumns: 3,
  stackDirection: 'column' as 'row' | 'column',
  viewMode: 'table',
  showAdvanced: false,
  loginEmail: '',
  loginPassword: '',
  loginEmailError: '',
  loginPasswordError: '',
  signupEmail: '',
  signupName: '',
  signupPassword: '',
  resetToken: '',
  resetPassword: '',
  inviteToken: '',
  statusMessage: '',
  errorMessage: ''
}

export default defineStore({ initial: 'initialSession', scope: 'app' })
