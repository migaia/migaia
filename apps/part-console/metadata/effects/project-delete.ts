/** Deletes the project the manage dialog is about once its id was typed (`org.deleteProject`). */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { sendManaged, type IProjectManageCatalog } from '../helpers/project-manage.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: { readonly catalog: IProjectManageCatalog }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Seconds in a day; the purge delay is shown in whole days. */
const DAY_SECONDS = 86400

/**
 * Checks the typed id on the field (empty, or not the project's id, sends nothing), then deletes.
 * On success the dialog closes and a toast says in how many days the project is purged.
 */
export async function runProjectDelete(ctx: ICtx): Promise<void> {
  /** UI state. */
  const u = ctx.stores.ui.get()
  /** UI locale. */
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  /** Typed confirmation. */
  const typed = String(u.projectDeleteConfirm ?? '').trim()
  if (typed !== String(u.projectManageId ?? '')) {
    ctx.stores.ui.setField(
      'projectDeleteConfirmError',
      tConsole(
        locale,
        typed === '' ? 'project.deleteConfirmRequired' : 'project.deleteConfirmMismatch'
      )
    )
    return
  }
  /** Service answer. */
  const res = (await sendManaged(
    ctx.stores,
    ctx.resources.catalog,
    'org.deleteProject',
    { confirm: typed },
    locale
  )) as { readonly output?: { readonly purgeInSeconds?: number } } | undefined
  if (res === undefined) return
  /** Whole days before the purge. */
  const days = Math.ceil(Number(res.output?.purgeInSeconds ?? 0) / DAY_SECONDS)
  succeedAction(
    ctx.stores.session,
    tConsole(locale, 'project.deleted').replace('{days}', String(days))
  )
}

export default defineEffect({
  run: 'runProjectDelete',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
