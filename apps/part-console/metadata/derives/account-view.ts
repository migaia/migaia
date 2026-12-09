/** Account sections of the profile page: name, email, default organization, sessions and tokens. */
import { SessionApp } from '@migaia/part-contract/commands'
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import { formatMessage } from '@migaia/part-runtime'
import { AccountAction } from '../helpers/account-actions.ts'
import { accountUser, deviceName } from '../helpers/account-rules.ts'
import { formatRelativeTime } from '../helpers/format.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { parseMe, resolveTenantLabel } from '../helpers/shell-parse.ts'
import { tConsole } from '../messages/console.ts'

/** Records of list `raw`; anything else reads as empty. */
function asRecords(raw: unknown): readonly Record<string, unknown>[] {
  return Array.isArray(raw) ? (raw as readonly Record<string, unknown>[]) : []
}

/** Text of field `key` of `row`. */
function text(row: Readonly<Record<string, unknown>>, key: string): string {
  return typeof row[key] === 'string' ? (row[key] as string) : ''
}

/** Name of session application `app` (`console` or `editor`); another value shows as sent. */
function appName(app: string, locale: string): string {
  if (app === SessionApp.console) return tConsole(locale, 'account.appConsole')
  if (app === SessionApp.editor) return tConsole(locale, 'account.appEditor')
  return app
}

/**
 * Session rows, this browser first: device and app, when last used, and whether it may be signed
 * out from here.
 */
function sessionRows(raw: unknown, locale: string) {
  /** Rows in service order. */
  const rows = asRecords(raw).map((s) => {
    /** Whether this is the browser showing the page (signed out by "sign out" instead). */
    const current = s.current === true
    /** Seconds since the session was last used. */
    const ago = typeof s.lastUsedSecondsAgo === 'number' ? s.lastUsedSecondsAgo : 0
    /** Device and app, e.g. `Chrome · macOS · Console`. */
    const name = [deviceName(text(s, 'device')), appName(text(s, 'app'), locale)]
      .filter((part) => part !== '')
      .join(' · ')
    /** This browser, or when the session was last used. */
    const detail = current
      ? tConsole(locale, 'account.sessionCurrent')
      : formatMessage(tConsole(locale, 'account.sessionLastUsed'), {
          when: formatRelativeTime(Date.now() - ago * 1000, locale).relative
        })
    return {
      id: text(s, 'publicId'),
      publicId: text(s, 'publicId'),
      name,
      detail,
      /** Name the sign-out confirm shows; the last use tells same-named sessions apart. */
      revokeName: `${name} (${detail})`,
      canRevoke: !current
    }
  })
  return [...rows.filter((r) => !r.canRevoke), ...rows.filter((r) => r.canRevoke)]
}

/** Token rows: label, access and the date it stops working. */
function tokenRows(raw: unknown, locale: string) {
  return asRecords(raw).map((t) => {
    /** Seconds until the token expires. */
    const left = typeof t.expiresInSeconds === 'number' ? t.expiresInSeconds : 0
    return {
      id: text(t, 'id'),
      label: text(t, 'label'),
      access: tConsole(
        locale,
        t.access === 'write' ? 'profile.tokenAccessWrite' : 'profile.tokenAccessRead'
      ),
      detail: formatMessage(tConsole(locale, 'account.tokenExpires'), {
        when: formatRelativeTime(Date.now() + left * 1000, locale).absolute
      })
    }
  })
}

/** Refusal shown in account form `action`: the last one, when it belongs to that form. */
function formError(forms: Readonly<Record<string, unknown>>, action: string): string {
  return forms.accountErrorFor === action ? String(forms.accountError ?? '') : ''
}

/**
 * Computes the account sections. A form value the user has not touched (`null`) shows the saved
 * value, so the name field starts with the current name.
 */
export function computeAccountView(stores: {
  readonly session: Record<string, unknown>
  readonly forms: Record<string, unknown>
  readonly catalog: Record<string, unknown>
}) {
  /** UI locale. */
  const locale = normalizeUiLocale(stores.session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Signed-in user. */
  const me = parseMe(stores.catalog.me)
  /** Saved account fields. */
  const account = accountUser(stores.catalog.me)
  /** Form values. */
  const f = stores.forms
  /** Sessions shown. */
  const sessions = sessionRows(stores.catalog.sessions, locale)
  /** Tokens shown. */
  const tokens = tokenRows(stores.catalog.personalTokens, locale)
  return {
    profileName:
      f.profileName === null || f.profileName === undefined
        ? me.userDisplayName
        : String(f.profileName),
    email: me.userEmail,
    defaultTenant:
      typeof f.defaultTenant === 'string' && f.defaultTenant !== ''
        ? f.defaultTenant
        : account.defaultTenant,
    tenantOptions: me.tenants.map((t) => ({
      id: t.id,
      value: t.id,
      label: resolveTenantLabel(t, t.id, me.userDisplayName, locale)
    })),
    sessionRows: sessions,
    hasSessions: sessions.length > 0,
    hasOtherSessions: sessions.some((s) => s.canRevoke),
    tokenRows: tokens,
    hasTokens: tokens.length > 0,
    errorSaveProfile: formError(f, AccountAction.saveProfile),
    errorChangeEmail: formError(f, AccountAction.changeEmail),
    errorChangePassword: formError(f, AccountAction.changePassword),
    errorSetDefaultTenant: formError(f, AccountAction.setDefaultTenant),
    busySaveProfile: f.accountBusy === AccountAction.saveProfile,
    busyChangeEmail: f.accountBusy === AccountAction.changeEmail,
    busyChangePassword: f.accountBusy === AccountAction.changePassword
  }
}

export default defineDerive({
  reads: ['session', 'forms', 'catalog'],
  compute: 'computeAccountView'
})
