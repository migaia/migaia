/** Archives the project the manage dialog is about (`org.archiveProject`). */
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

/** Archives the project; on success the dialog closes and a toast says so. */
export async function runProjectArchive(ctx: ICtx): Promise<void> {
  /** UI locale. */
  const locale = normalizeUiLocale(ctx.stores.session.get().locale, CONSOLE_DEFAULT_LOCALE)
  if (
    (await sendManaged(ctx.stores, ctx.resources.catalog, 'org.archiveProject', {}, locale)) !==
    undefined
  )
    succeedAction(ctx.stores.session, tConsole(locale, 'project.archived'))
}

export default defineEffect({
  run: 'runProjectArchive',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
