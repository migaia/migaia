/** Texts of the shared confirm dialog for the action it is about. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { ConfirmKind } from '../helpers/confirm-kind.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Title, message and confirm label keys of each action; `{name}`/`{from}`/`{to}` are filled in. */
const TEXTS: Readonly<
  Record<
    ConfirmKind,
    {
      readonly title: IConsoleMessageKey
      readonly message: IConsoleMessageKey
      readonly label: IConsoleMessageKey
    }
  >
> = {
  [ConfirmKind.removeMember]: {
    title: 'confirm.removeMemberTitle',
    message: 'confirm.removeMemberMessage',
    label: 'member.removeBtn'
  },
  [ConfirmKind.revokeInvite]: {
    title: 'confirm.revokeInviteTitle',
    message: 'confirm.revokeInviteMessage',
    label: 'member.inviteRevokeBtn'
  },
  [ConfirmKind.revokeGrant]: {
    title: 'confirm.revokeGrantTitle',
    message: 'confirm.revokeGrantMessage',
    label: 'member.revokeBtn'
  },
  [ConfirmKind.deleteAsset]: {
    title: 'confirm.deleteAssetTitle',
    message: 'confirm.deleteAssetMessage',
    label: 'gov.deleteBtn'
  },
  [ConfirmKind.promote]: {
    title: 'confirm.promoteTitle',
    message: 'confirm.promoteMessage',
    label: 'delivery.promoteProdBtn'
  },
  [ConfirmKind.rollback]: {
    title: 'delivery.rollbackConfirmTitle',
    message: 'confirm.rollbackMessage',
    label: 'builds.rollbackShort'
  },
  [ConfirmKind.revokeSession]: {
    title: 'confirm.revokeSessionTitle',
    message: 'confirm.revokeSessionMessage',
    label: 'account.revokeSessionBtn'
  },
  [ConfirmKind.revokeOtherSessions]: {
    title: 'confirm.revokeOthersTitle',
    message: 'confirm.revokeOthersMessage',
    label: 'account.revokeOthersBtn'
  },
  [ConfirmKind.revokeToken]: {
    title: 'confirm.revokeTokenTitle',
    message: 'confirm.revokeTokenMessage',
    label: 'account.revokeTokenBtn'
  }
}

/** Computes the dialog's title, message and confirm label from `ui.confirmKind`. */
export function computeConfirmView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
  readonly forms: Record<string, unknown>
}) {
  /** UI locale. */
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** UI state. */
  const u = stores.ui
  /** Text keys; an unknown kind falls back to the member texts but the dialog is closed then. */
  const keys =
    TEXTS[
      (Object.hasOwn(TEXTS, String(u.confirmKind)) ? u.confirmKind : 'removeMember') as ConfirmKind
    ]
  /** Who or what is named: the grant's workspace, else the remembered name. */
  const name =
    u.confirmKind === ConfirmKind.revokeGrant
      ? String(u.grantWorkspaceId ?? '')
      : String(u.confirmName ?? '')
  /** Environment action pair. */
  const from = String(stores.forms.promoteFromEnv || 'staging')
  /** Target environment. */
  const to = String(
    (u.confirmKind === ConfirmKind.rollback
      ? stores.forms.rollbackEnv
      : stores.forms.promoteToEnv) || 'prod'
  )
  return {
    title: tConsole(locale, keys.title),
    message: tConsole(locale, keys.message)
      .replace('{name}', name)
      .replace('{from}', from)
      .replace('{to}', to),
    confirmLabel: tConsole(locale, keys.label)
  }
}

export default defineDerive({ reads: ['session', 'ui', 'forms'], compute: 'computeConfirmView' })
