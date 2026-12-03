/** Promotes a build between delivery environments via `POST .../env/:env/promote`. */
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
  readonly stores: { readonly session: IMutableStore; readonly forms: IMutableStore }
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

/** Promotes the active project build from `promoteFromEnv` to `promoteToEnv`. */
export async function runPromoteEnv(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const project = String(coords.project || s.activeProject || '')
  const toEnv = String(f.promoteToEnv || 'prod')
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(project)}/env/${encodeURIComponent(toEnv)}/promote`,
    payload: { from: String(f.promoteFromEnv || 'staging') }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'delivery.promoted'))
}

export default defineEffect({
  run: 'runPromoteEnv',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
