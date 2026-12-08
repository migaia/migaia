/** Shared send step of console form dialogs: busy state and in-dialog refusals (`<= 50` lines). */
import { defineHelper } from '@migaia/part-host'
import { type IMutableStore } from './action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from './error-messages.ts'

/** Catalog surface a dialog sends through. */
export type IDialogCatalog = {
  mutate(a: {
    readonly path: string
    readonly payload: Readonly<Record<string, unknown>>
  }): Promise<unknown>
}

/**
 * Sends `payload` to `path` for the open form dialog. Ignored while the dialog already sends
 * (`ui.dialogBusy`); busy while it runs. A refusal is shown inside the dialog (`ui.dialogError`)
 * and answers `undefined`; success answers the service answer and leaves closing to the caller.
 */
export async function sendInDialog(
  ui: IMutableStore,
  catalog: IDialogCatalog,
  path: string,
  payload: Readonly<Record<string, unknown>>,
  locale: string
): Promise<ICatalogErrorEnvelope | undefined> {
  if (ui.get().dialogBusy === true) return undefined
  ui.setField('dialogError', '')
  ui.setField('dialogBusy', true)
  /** Service answer. */
  const res = (await catalog
    .mutate({ path, payload })
    .finally(() => ui.setField('dialogBusy', false))) as ICatalogErrorEnvelope | undefined
  /** Localized refusal, if any. */
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ui.setField('dialogError', err)
    return undefined
  }
  return res ?? {}
}

export default defineHelper({})
