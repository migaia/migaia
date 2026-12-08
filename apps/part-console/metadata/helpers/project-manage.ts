/** Shared send step of the project manage dialog (`<= 50` lines). */
import { defineHelper } from '@migaia/part-host'
import { projectCoords, workspaceCommandPath, type IMutableStore } from './action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from './error-messages.ts'

/** Catalog surface the dialog's effects use. */
export type IProjectManageCatalog = {
  mutate(a: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown>
}

/**
 * Sends project command `command` for the project the manage dialog is about, with `extra` input.
 * Ignored while another request of the dialog runs; busy while it runs. A failure is shown inside
 * the dialog and answers `undefined`; success closes the dialog and answers the service answer.
 */
export async function sendManaged(
  stores: { readonly session: IMutableStore; readonly ui: IMutableStore },
  catalog: IProjectManageCatalog,
  command: string,
  extra: Readonly<Record<string, unknown>>,
  locale: string
): Promise<ICatalogErrorEnvelope | undefined> {
  /** UI state. */
  const u = stores.ui.get()
  /** Project id. */
  const project = String(u.projectManageId ?? '')
  if (project === '' || u.projectManageBusy === true) return undefined
  stores.ui.setField('projectManageError', '')
  stores.ui.setField('projectManageBusy', true)
  /** Service answer. */
  const res = (await catalog
    .mutate({
      path: workspaceCommandPath(projectCoords(stores.session.get()), command),
      payload: { project, ...extra }
    })
    .finally(() => stores.ui.setField('projectManageBusy', false))) as
    | ICatalogErrorEnvelope
    | undefined
  /** Localized failure, if any. */
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    stores.ui.setField('projectManageError', err)
    return undefined
  }
  stores.ui.setField('projectManageOpen', false)
  return res
}

export default defineHelper({})
