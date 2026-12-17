/** Starts a new app project in a chosen workspace from the organization home. */
import { defineEffect } from '@migaia/part-host'
import { routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Closes the workspace picker, opens the new-project wizard at its first step as an app, and goes
 * to the page of `detail.workspace`, which hosts the wizard. The UI store is app-scoped, so the
 * wizard is already open when the workspace page mounts.
 */
export async function runOpenProjectWizard(ctx: ICtx): Promise<void> {
  /** Workspace picked in the dialog. */
  const workspace = String(ctx.detail?.workspace ?? '')
  /** Organization of the open page. */
  const tenant = String(
    routeCoordsFromLocation().tenant || ctx.stores.session.get().activeTenant || ''
  )
  if (workspace === '' || tenant === '') return
  ctx.stores.ui.setField('pickProjectWsOpen', false)
  ctx.stores.ui.setField('newProjectKind', 'app')
  ctx.stores.ui.setField('createProjStep', 1)
  ctx.stores.ui.setField('createProjOpen', true)
  ctx.stores.session.setField('activeWorkspace', workspace)
  navigateTo(`/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`)
}

export default defineEffect({
  run: 'runOpenProjectWizard',
  reads: ['session'],
  writes: ['session', 'ui']
})
