/** Pending invitations of the open organization, for the members page. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

/** Seconds in a day, to show an expiry in whole days. */
const DAY_SECONDS = 86_400

/** Expiry text of one invite: expired, or the whole days left (at least one). */
function expiryText(invite: Readonly<Record<string, unknown>>, locale: string): string {
  if (invite.expired === true) return tConsole(locale, 'member.inviteExpired')
  /** Whole days left. */
  const days = Math.max(1, Math.ceil(Number(invite.expiresInSeconds ?? 0) / DAY_SECONDS))
  return tConsole(locale, 'member.inviteExpiresIn').replace('{days}', String(days))
}

/** Computes one row per pending invite: email, role and expiry in one line. */
export function computeInvitesView(stores: {
  readonly session: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  /** UI locale. */
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Invites the service listed. */
  const raw = Array.isArray(stores.catalog.invites)
    ? (stores.catalog.invites as readonly Record<string, unknown>[])
    : []
  /** One row per invite with an id. */
  const inviteRows = raw
    .filter((i) => typeof i.id === 'string' && i.id !== '')
    .map((i) => {
      /** Invited address. */
      const email = String(i.email ?? '')
      /** Role label. */
      const role = tConsole(locale, i.role === 'admin' ? 'role.admin' : 'role.member')
      return {
        id: String(i.id),
        email,
        summary: `${email} · ${role} · ${expiryText(i, locale)}`
      }
    })
  /** Roles an invite may grant: the service accepts admin or member, not owner. */
  const inviteRoleOptions = [
    { id: 'member', label: tConsole(locale, 'role.member') },
    { id: 'admin', label: tConsole(locale, 'role.admin') }
  ]
  return { inviteRows, hasInvites: inviteRows.length > 0, inviteRoleOptions }
}

export default defineDerive({ reads: ['session', 'catalog'], compute: 'computeInvitesView' })
