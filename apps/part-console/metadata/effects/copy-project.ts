/** Copies a project into a target organization/workspace via `POST .../copy`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { navigateTo } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
  }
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

/** Submits a project copy request from the copy dialog form with field-level error reporting. */
export async function runCopyProject(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const u = ctx.stores.ui.get()
  if (String(u.dialogNameError ?? '') !== '' || String(u.dialogSlugError ?? '') !== '') return
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const coords = routeCoordsFromLocation()
  const sourceTenant = String(coords.tenant || s.activeTenant || '')
  const sourceWorkspace = String(coords.workspace || s.activeWorkspace || '')
  const sourceProject = String(f.copySourceProject || coords.project || s.activeProject || '')
  const targetTenant = String(f.copyTargetTenant || sourceTenant).trim()
  const targetWorkspace = String(f.copyTargetWorkspace || sourceWorkspace || 'main').trim()
  const targetProject = String(f.copyTargetProject ?? '').trim()
  const targetTitle = String(f.copyTargetTitle || targetProject).trim()
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(sourceTenant)}/w/${encodeURIComponent(sourceWorkspace)}/p/${encodeURIComponent(sourceProject)}/copy`,
    payload: {
      name: targetProject,
      title: targetTitle,
      workspace: targetWorkspace,
      targetTenantId: targetTenant,
      targetWorkspaceId: targetWorkspace
    }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    ctx.stores.ui.setField('dialogSlugError', err)
    ctx.stores.session.setField('errorMessage', err)
    return
  }
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  if (targetTenant !== '' && targetWorkspace !== '' && targetProject !== '') {
    navigateTo(
      `/t/${encodeURIComponent(targetTenant)}/w/${encodeURIComponent(targetWorkspace)}/p/${encodeURIComponent(targetProject)}`,
      { preserveStatus: true }
    )
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'project.copied'))
}

export default defineEffect({
  run: 'runCopyProject',
  reads: ['session', 'ui', 'forms'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
