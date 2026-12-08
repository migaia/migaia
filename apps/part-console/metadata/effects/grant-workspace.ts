/** Grants workspace access to a member via `org.grant`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { sendInDialog } from '../helpers/dialog-send.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Submits `org.grant` for the selected member and workspace. */
export async function runGrantWorkspace(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  const principal = String(u.selectedMemberId ?? '').trim()
  const wsId = String(u.grantWorkspaceId ?? '').trim()
  if (principal === '' || wsId === '') {
    ctx.stores.ui.setField('dialogError', tConsole(locale, 'member.grantWorkspaceRequired'))
    return
  }
  /** Service answer; `undefined` when refused (shown inside the dialog). */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(wsId)}/cmd/org.grant`,
    { principal, scope: { workspace: wsId }, access: String(u.grantAccess ?? 'write') },
    locale
  )
  if (res === undefined) return
  succeedAction(ctx.stores.session, tConsole(locale, 'member.grantUpdated'))
}

export default defineEffect({
  run: 'runGrantWorkspace',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
