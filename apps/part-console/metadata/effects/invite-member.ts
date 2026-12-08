/** Invites one person by email into the active organization via `org.invite`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { sendInDialog, type IDialogCatalog } from '../helpers/dialog-send.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
  }
  readonly resources: { readonly catalog: IDialogCatalog }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Loose address check: one `@` with text before it and a dotted domain after it. */
const EMAIL_SHAPE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Checks the typed email (missing or malformed shows on the field), then sends one invite with the
 * chosen role. A refusal stays inside the dialog; success closes it, clears the email and says so.
 */
export async function runInviteMember(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** Forms state. */
  const f = ctx.stores.forms.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Typed email. */
  const email = String(f.inviteEmail ?? '').trim()
  /** Field problem, if any. */
  const problem =
    email === ''
      ? tConsole(locale, 'members.emailRequired')
      : EMAIL_SHAPE.test(email)
        ? ''
        : tConsole(locale, 'members.emailInvalid')
  ctx.stores.ui.setField('inviteEmailError', problem)
  if (problem !== '') return
  /** Tenant id from the route, else the active one. */
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  /** Role the invite grants; the service accepts admin or member. */
  const role = f.inviteRole === 'admin' ? 'admin' : 'member'
  /** Service answer; `undefined` when refused. */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `/api/t/${encodeURIComponent(tenant)}/cmd/org.invite`,
    { invites: [{ email, role }] },
    locale
  )
  if (res === undefined) return
  ctx.stores.ui.setField('inviteMemberOpen', false)
  ctx.stores.forms.setField('inviteEmail', '')
  succeedAction(ctx.stores.session, tConsole(locale, 'member.invited'))
}

export default defineEffect({
  run: 'runInviteMember',
  reads: ['session', 'ui', 'forms'],
  writes: ['session', 'ui', 'forms'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
