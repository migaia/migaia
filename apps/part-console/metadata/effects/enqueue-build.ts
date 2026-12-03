/** Enqueues an isolated project build and publishes its artifact to `dev`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Triggers a build and publishes to the `dev` environment. */
export async function runEnqueueBuild(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const project = String(coords.project || s.activeProject || '')
  const pBase = `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}`
  const buildRes = (await ctx.resources.catalog.mutate({
    path: `${pBase}/builds`,
    payload: {}
  })) as (ICatalogErrorEnvelope & { readonly build?: { readonly id?: string } }) | undefined
  const err = localizeCatalogError(buildRes, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  if (buildRes?.build?.id) {
    const pubRes = (await ctx.resources.catalog.mutate({
      path: `${pBase}/env/staging/publish`,
      payload: { buildId: buildRes.build.id }
    })) as ICatalogErrorEnvelope | undefined
    const pubErr = localizeCatalogError(pubRes, locale)
    if (pubErr !== undefined) {
      ctx.stores.session.setField('errorMessage', pubErr)
      return
    }
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'delivery.buildQueued'))
}

export default defineEffect({
  run: 'runEnqueueBuild',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
