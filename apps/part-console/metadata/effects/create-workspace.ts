/** Creates a new workspace in the active organization via `org.createWorkspace`. */
import { defineEffect } from '@migaia/part-host'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { navigateTo, SLUG_PATTERN } from '../helpers/nav.ts'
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

/** Validates workspace slug and submits `org.createWorkspace`. */
export async function runCreateWorkspace(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = String(s.locale ?? 'zh')
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  const wsId = String(f.newWorkspaceId ?? '').trim()
  const wsTitle = String(f.newWorkspaceTitle ?? '').trim()
  if (!SLUG_PATTERN.test(wsId)) {
    ctx.stores.session.setField('errorMessage', tConsole(locale, 'workspace.slugInvalid'))
    return
  }
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/cmd/org.createWorkspace`,
    payload: { id: wsId, title: wsTitle || wsId }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  ctx.stores.session.setField('activeWorkspace', wsId)
  succeedAction(ctx.stores.session, tConsole(locale, 'workspace.created'))
  if (tenant !== '') {
    navigateTo(`/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(wsId)}`)
  }
}

export default defineEffect({
  run: 'runCreateWorkspace',
  reads: ['session', 'forms'],
  writes: ['session'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
