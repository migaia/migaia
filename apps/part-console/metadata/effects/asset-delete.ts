/** Deletes the asset the confirmation dialog is about (`asset.delete`). */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  projectCoords,
  succeedAction,
  workspaceCommandPath,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  /** `force: true` deletes an asset that draft files still use. */
  readonly detail?: { readonly force?: boolean }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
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

/** Answer of `asset.delete`. */
type IDeleteAnswer = ICatalogErrorEnvelope & {
  readonly output?: { readonly deleted?: boolean; readonly usages?: number }
}

/**
 * Deletes the asset. When draft files still use it the service keeps it and reports how many; the
 * dialog then stays open with that count and a second confirm sends `force`. Failures stay in the
 * dialog; success closes it.
 */
export async function runAssetDelete(ctx: ICtx): Promise<void> {
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI state. */
  const u = ctx.stores.ui.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Content hash of the asset. */
  const id = String(u.assetDeleteId ?? '')
  if (id === '' || u.assetDeleting === true) return
  /** Coordinates of the project. */
  const coords = projectCoords(s)
  ctx.stores.ui.setField('assetDialogError', '')
  ctx.stores.ui.setField('assetDeleting', true)
  try {
    /** Service answer. */
    const res = (await ctx.resources.catalog.mutate({
      path: workspaceCommandPath(coords, 'asset.delete'),
      payload:
        ctx.detail?.force === true
          ? { project: coords.project, id, force: true }
          : { project: coords.project, id }
    })) as IDeleteAnswer | undefined
    /** Localized failure, if any. */
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      ctx.stores.ui.setField('assetDialogError', err)
      return
    }
    if (res?.output?.deleted === false) {
      ctx.stores.ui.setField('assetDeleteUsages', Number(res.output.usages ?? 0))
      return
    }
    ctx.stores.ui.setField('assetDeleteOpen', false)
    ctx.stores.ui.setField('assetDeleteUsages', 0)
    succeedAction(ctx.stores.session, tConsole(locale, 'assets.deleted'))
  } finally {
    ctx.stores.ui.setField('assetDeleting', false)
  }
}

export default defineEffect({
  run: 'runAssetDelete',
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
