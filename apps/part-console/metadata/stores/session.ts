import { defineStore } from '@migaia/part-host'
import {
  readLocalePreference,
  readThemePreference,
  type ConsoleThemeMode
} from '../helpers/preferences.ts'

/** Initial console session, theme/locale preferences, layout toggles, and authentication form state. */
export const initialSession = {
  userId: '',
  displayName: '',
  email: '',
  activeTenant: '',
  activeWorkspace: '',
  activeProject: '',
  locale: readLocalePreference() as string,
  theme: readThemePreference() as ConsoleThemeMode,
  paletteOpen: false,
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
  signupOrgName: '',
  signupOrgNameError: '',
  signupPassword: '',
  signupEmailError: '',
  signupPasswordError: '',
  resetToken: '',
  resetPassword: '',
  resetTokenError: '',
  resetPasswordError: '',
  inviteToken: '',
  inviteTokenError: '',
  /** Invitation opened before signing in; the next sign-in returns to it once. */
  pendingInvite: '',
  statusMessage: '',
  errorMessage: '',
  authSubmitting: false
}

export default defineStore({ initial: 'initialSession', scope: 'app' })
