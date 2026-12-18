/** Runs the action the shared confirm dialog is about, after the user confirmed it. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { projectCoords, succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { confirmRequest } from '../helpers/confirm-action.ts'
import { ConfirmKind, isConfirmKind } from '../helpers/confirm-kind.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources: {
    readonly governance: {
      governance(a: { readonly tenant: string }): Promise<unknown>
    }
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Sends the confirmed action, busy while it runs; a press while busy is ignored. A refusal stays
 * inside the dialog. On success the dialog closes, a toast says what happened, a deleted governance
 * asset leaves the list, and a revoked token's one-time secret is hidden.
 */
export async function runConfirmRun(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI state. */
  const ui = ctx.stores.ui.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  if (ui.confirmBusy === true || !isConfirmKind(ui.confirmKind)) return
  /** Request of the confirmed action. */
  const req = confirmRequest(ui.confirmKind, { session: s, ui, forms: ctx.stores.forms.get() })
  if (req === undefined) {
    // Nothing to act on (no workspace chosen, malformed key): say so rather than do nothing.
    ctx.stores.ui.setField('confirmError', tConsole(locale, 'err.inputInvalid'))
    return
  }
  /** Action and target this run is about, kept apart from later UI changes. */
  const kind = ui.confirmKind
  /** Target of this run. */
  const target = ui.confirmTarget
  ctx.stores.ui.setField('confirmError', '')
  ctx.stores.ui.setField('confirmBusy', true)
  /** Relay answer. */
  const res = (await ctx.resources.catalog
    .mutate({ path: req.path, payload: req.payload })
    .finally(() => ctx.stores.ui.setField('confirmBusy', false))) as
    | ICatalogErrorEnvelope
    | undefined
  /** Localized refusal, if any. */
  const err = localizeCatalogError(res, locale)
  /** UI state now; the user may have cancelled or opened another confirm meanwhile. */
  const now = ctx.stores.ui.get()
  if (err !== undefined) {
    if (now.confirmOpen === true) ctx.stores.ui.setField('confirmError', err)
    else ctx.stores.session.setField('errorMessage', err)
    return
  }
  if (now.confirmKind === kind && now.confirmTarget === target) {
    ctx.stores.ui.setField('confirmOpen', false)
  }
  // A revoke is confirmed on top of the grant dialog it came from; that dialog is done too.
  if (kind === ConfirmKind.revokeGrant) ctx.stores.ui.setField('editGrantOpen', false)
  if (kind === ConfirmKind.deleteAsset) {
    ctx.stores.catalog.setField(
      'governance',
      await ctx.resources.governance.governance({ tenant: projectCoords(s).tenant })
    )
  }
  // The secret of the token just revoked no longer works, so the profile page stops showing it.
  if (kind === ConfirmKind.revokeToken && ctx.stores.forms.get().createdTokenId === target)
    ctx.stores.forms.setField('createdToken', '')
  succeedAction(ctx.stores.session, tConsole(locale, req.done))
}

export default defineEffect({
  run: 'runConfirmRun',
  reads: ['session', 'ui', 'forms'],
  writes: ['session', 'ui', 'forms', 'catalog'],
  resources: ['catalog', 'governance'],
  input: 'console-action-input',
  result: 'action-result'
})
