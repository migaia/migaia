/** Saves the current project draft as a named version (`draft.checkpoint`). */
import { LABEL_PATTERN } from '@migaia/part-contract/commands'
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { sendVersioned, type IHistoryCatalog } from '../helpers/draft-version.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: { readonly catalog: IHistoryCatalog }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Version label grammar, owned by the command contract: 1–64 characters, no `:`, whitespace or
 * control.
 */
const VERSION_LABEL = new RegExp(LABEL_PATTERN, 'u')

/**
 * Checks the name, then saves; the description is optional. Ignores a second submit while one runs;
 * a failure stays in the dialog, success closes it.
 */
export async function runHistorySave(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI state. */
  const u = ctx.stores.ui.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  if (u.historySaving === true) return
  /** Typed version name. */
  const label = String(u.versionNameDraft ?? '').trim()
  if (!VERSION_LABEL.test(label)) {
    ctx.stores.ui.setField('versionNameError', tConsole(locale, 'history.nameInvalid'))
    return
  }
  /** Typed description. */
  const description = String(u.versionNoteDraft ?? '').trim()
  ctx.stores.ui.setField('versionNameError', '')
  ctx.stores.ui.setField('historyDialogError', '')
  ctx.stores.ui.setField('historySaving', true)
  try {
    /** Failure text, if any. */
    const err = await sendVersioned(ctx.resources.catalog, s, 'draft.checkpoint', {
      label,
      note: description === '' ? { title: label } : { title: label, description }
    })
    if (err !== undefined) {
      ctx.stores.ui.setField('historyDialogError', err)
      return
    }
    ctx.stores.ui.setField('versionNameDraft', '')
    ctx.stores.ui.setField('versionNoteDraft', '')
    ctx.stores.ui.setField('saveVersionOpen', false)
    succeedAction(ctx.stores.session, tConsole(locale, 'history.saved'))
  } finally {
    ctx.stores.ui.setField('historySaving', false)
  }
}

export default defineEffect({
  run: 'runHistorySave',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
