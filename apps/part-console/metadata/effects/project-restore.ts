/** Brings a shelved project back: unarchives an archived one, restores a deleted one. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  projectCoords,
  succeedAction,
  workspaceCommandPath,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { ProjectShelf } from '../helpers/project-shelf.ts'
import type { IProjectManageCatalog } from '../helpers/project-manage.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  /** `value`: project id; `shelf`: where the project is (`archived` or `deleted`). */
  readonly detail?: { readonly value?: string; readonly shelf?: string }
  readonly stores: { readonly session: IMutableStore }
  readonly resources: { readonly catalog: IProjectManageCatalog }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Sends the command of the project's shelf; a failure shows in the page banner, success toasts. */
export async function runProjectRestore(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Project id. */
  const project = ctx.detail?.value
  if (!project) return
  /** True for a deleted project waiting for purge. */
  const deleted = ctx.detail?.shelf === ProjectShelf.deleted
  /** Service answer. */
  const res = (await ctx.resources.catalog.mutate({
    path: workspaceCommandPath(
      projectCoords(s),
      deleted ? 'org.restoreProject' : 'org.unarchiveProject'
    ),
    payload: { project }
  })) as ICatalogErrorEnvelope | undefined
  /** Localized failure, if any. */
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  succeedAction(
    ctx.stores.session,
    tConsole(locale, deleted ? 'project.restored' : 'project.unarchived')
  )
}

export default defineEffect({
  run: 'runProjectRestore',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
