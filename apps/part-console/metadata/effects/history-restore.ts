/** Restores the project draft to the version the confirmation dialog is about (`draft.restore`). */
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
 * Restores; the service keeps a backup of unsaved changes first. Ignores a second confirm while one
 * runs; a failure stays in the dialog, success closes it.
 */
export async function runHistoryRestore(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI state. */
  const u = ctx.stores.ui.get()
  /** Version reference to restore. */
  const ref = String(u.historyRestoreRef ?? '')
  if (ref === '' || u.historyRestoring === true) return
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Title of the restore entry the timeline shows; the service requires one. */
  const title = tConsole(locale, 'history.restoreNoteTitle').replace(
    '{name}',
    String(u.historyRestoreName || ref)
  )
  ctx.stores.ui.setField('historyDialogError', '')
  ctx.stores.ui.setField('historyRestoring', true)
  try {
    /** Failure text, if any. */
    const err = await sendVersioned(ctx.resources.catalog, s, 'draft.restore', {
      ref,
      note: { title }
    })
    if (err !== undefined) {
      ctx.stores.ui.setField('historyDialogError', err)
      return
    }
    ctx.stores.ui.setField('historyRestoreOpen', false)
    succeedAction(ctx.stores.session, tConsole(locale, 'history.restored'))
  } finally {
    ctx.stores.ui.setField('historyRestoring', false)
  }
}

export default defineEffect({
  run: 'runHistoryRestore',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
