/** Mints a one-time editor launch ticket via `editor.launch` and opens `part-editor`. */
import { defineEffect } from '@migaia/part-host'
import { failAction, routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: { readonly project?: string }
  readonly stores: { readonly session: IMutableStore }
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

/** Calls `editor.launch` for the explicit or active project and redirects to the editor URL. */
export async function runOpenEditor(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = String(s.locale ?? 'zh')
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const targetProject = String(
    ctx.detail?.project ?? (coords.project || s.activeProject || '')
  ).trim()
  if (tenant === '' || workspace === '' || targetProject === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/cmd/editor.launch`,
    payload: { project: targetProject }
  })) as (ICatalogErrorEnvelope & { readonly output?: { readonly url?: string } }) | undefined
  const url = res?.output?.url
  if (res?.ok !== true || typeof url !== 'string' || url === '') {
    failAction(
      ctx.stores.session,
      localizeCatalogError(res, locale) ?? tConsole(locale, 'project.openEditorError')
    )
    return
  }
  if (typeof globalThis.location === 'object') globalThis.location.assign(url)
}

export default defineEffect({
  run: 'runOpenEditor',
  reads: ['session'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
