/** Account forms of the profile page: what each one checks and sends (`<= 80` lines). */
import { defineHelper } from '@migaia/part-host'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'
import { passwordLengthError, type IAccountUser } from './account-rules.ts'

/** Account forms; `detail.action` of the `account-submit` effect holds one of these values. */
export const AccountAction = {
  /** Saves `forms.profileName` (else the current name) as the display name. */
  saveProfile: 'saveProfile',
  /** Mails a confirmation link to `forms.newEmail`, proven by `forms.emailPassword`. */
  changeEmail: 'changeEmail',
  /** Replaces the password after checking `forms.currentPassword`. */
  changePassword: 'changePassword',
  /** Makes `forms.defaultTenant` the organization opened after sign-in. */
  setDefaultTenant: 'setDefaultTenant'
} as const

export type AccountAction = keyof typeof AccountAction

/**
 * Request an account form sends, the toast its success shows, the form values success resets and
 * the ones a refusal resets (a refused choice shows the saved value again).
 */
export type IAccountRequest = {
  readonly path: string
  readonly payload: Readonly<Record<string, unknown>>
  readonly done: IConsoleMessageKey
  readonly reset: Readonly<Record<string, unknown>>
  readonly revert?: Readonly<Record<string, unknown>>
}

/** Form values of the profile page. */
type IForms = Readonly<Record<string, unknown>>

/** Whether `value` names an account form. */
export function isAccountAction(value: unknown): value is AccountAction {
  return typeof value === 'string' && Object.hasOwn(AccountAction, value)
}

/** Display name request: the edited name, else the current one; a blank name is refused. */
function profileRequest(
  locale: string,
  forms: IForms,
  user: IAccountUser
): IAccountRequest | string {
  /** Name to save. */
  const name = String(forms.profileName ?? user.displayName).trim()
  if (name === '') return tConsole(locale, 'account.errNameRequired')
  return {
    path: '/api/cmd/auth.updateProfile',
    payload: { displayName: name, expectedVersion: user.version },
    done: 'account.profileSaved',
    reset: { profileName: null }
  }
}

/** Email change request; the new address and the current password are both required. */
function emailRequest(locale: string, forms: IForms): IAccountRequest | string {
  /** New address. */
  const newEmail = String(forms.newEmail ?? '').trim()
  /** Current password. */
  const currentPassword = String(forms.emailPassword ?? '')
  if (newEmail === '' || currentPassword === '') return tConsole(locale, 'account.errEmailRequired')
  return {
    path: '/api/cmd/auth.requestEmailChange',
    payload: { newEmail, currentPassword },
    done: 'account.emailChangeSent',
    reset: { newEmail: '', emailPassword: '' }
  }
}

/** Password change request; the new password must be long enough and typed twice the same. */
function passwordRequest(locale: string, forms: IForms): IAccountRequest | string {
  /** New password. */
  const newPassword = String(forms.newPassword ?? '')
  /** Length refusal of the new password. */
  const short = passwordLengthError(locale, newPassword)
  if (short !== '') return short
  if (newPassword !== forms.confirmPassword) return tConsole(locale, 'account.errPasswordMismatch')
  return {
    path: '/api/cmd/auth.changePassword',
    payload: { currentPassword: String(forms.currentPassword ?? ''), newPassword },
    done: 'account.passwordChanged',
    reset: { currentPassword: '', newPassword: '', confirmPassword: '' }
  }
}

/** Request of account form `action`, or the message refusing it before anything is sent. */
export function accountRequest(
  action: AccountAction,
  locale: string,
  forms: IForms,
  user: IAccountUser
): IAccountRequest | string {
  if (action === AccountAction.saveProfile) return profileRequest(locale, forms, user)
  if (action === AccountAction.changeEmail) return emailRequest(locale, forms)
  if (action === AccountAction.changePassword) return passwordRequest(locale, forms)
  return {
    path: '/api/cmd/auth.setDefaultTenant',
    payload: { tenant: String(forms.defaultTenant ?? '') },
    done: 'account.defaultTenantSaved',
    reset: {},
    revert: { defaultTenant: '' }
  }
}

export default defineHelper({})
