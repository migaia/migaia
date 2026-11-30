/** Copies a project into a target workspace via `POST .../copy`. */
import { defineEffect } from '@migaia/part-host'
import {
  failAction,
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

/** Submits a project copy request from the copy dialog form. */
export async function runCopyProject(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = String(s.locale ?? 'zh')
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const project = String(coords.project || s.activeProject || '')
  const source = String(f.copySourceProject || project)
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(source)}/copy`,
    payload: {
      name: String(f.copyTargetProject ?? ''),
      title: String(f.copyTargetTitle || f.copyTargetProject || ''),
      workspace
    }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(ctx.stores.session, err)
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'project.copied'))
}

export default defineEffect({
  run: 'runCopyProject',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
