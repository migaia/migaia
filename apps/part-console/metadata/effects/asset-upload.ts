/** Uploads the file chosen in the asset dialog as a project asset. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { projectCoords, succeedAction, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly delivery: {
      upload(a: {
        readonly base: string
        readonly name: string
        readonly file: Blob
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Relay path the project's asset uploads go to. */
export function projectAssetsBase(session: Record<string, unknown>): string {
  /** Coordinates of the project. */
  const c = projectCoords(session)
  return `/api/t/${encodeURIComponent(c.tenant)}/w/${encodeURIComponent(c.workspace)}/p/${encodeURIComponent(c.project)}/assets`
}

/**
 * Sends the chosen file, named by the typed name or else the file name. Asks for a file first;
 * ignores a second submit while one runs; a failure stays in the dialog, success closes it.
 */
export async function runAssetUpload(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI state. */
  const u = ctx.stores.ui.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  if (u.assetUploading === true) return
  /** Chosen file. */
  const file = u.assetFile
  if (!(file instanceof Blob)) {
    ctx.stores.ui.setField('assetFileError', tConsole(locale, 'assets.fileRequired'))
    return
  }
  /** Typed name, else the file's own name. */
  const name = String(u.assetNameDraft ?? '').trim() || (file instanceof File ? file.name : 'asset')
  ctx.stores.ui.setField('assetFileError', '')
  ctx.stores.ui.setField('assetDialogError', '')
  ctx.stores.ui.setField('assetUploading', true)
  try {
    /** Relay answer. */
    const res = (await ctx.resources.delivery.upload({
      base: projectAssetsBase(s),
      name,
      file
    })) as ICatalogErrorEnvelope | undefined
    /** Localized failure, if any. */
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      ctx.stores.ui.setField('assetDialogError', err)
      return
    }
    ctx.stores.ui.setField('assetFile', null)
    ctx.stores.ui.setField('assetNameDraft', '')
    ctx.stores.ui.setField('uploadAssetOpen', false)
    succeedAction(ctx.stores.session, tConsole(locale, 'assets.uploaded'))
  } finally {
    ctx.stores.ui.setField('assetUploading', false)
  }
}

export default defineEffect({
  run: 'runAssetUpload',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['delivery'],
  input: 'console-action-input',
  result: 'action-result'
})
