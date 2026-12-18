/** Starts a new library project from the materials page, in the workspace's new-project wizard. */
import { defineEffect } from '@migaia/part-host'
import { projectCoords, type IMutableStore } from '../helpers/action-utils.ts'
import { navigateTo } from '../helpers/nav.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Sets the wizard's project kind to library and opens the new-project page of the workspace;
 * libraries are workspace projects like apps.
 */
export async function runOpenLibraryWizard(ctx: ICtx): Promise<void> {
  /** Project coordinates of the open page. */
  const coords = projectCoords(ctx.stores.session.get())
  ctx.stores.ui.setField('newProjectKind', 'library')
  navigateTo(
    `/t/${encodeURIComponent(coords.tenant)}/w/${encodeURIComponent(coords.workspace)}/new`
  )
}

export default defineEffect({
  run: 'runOpenLibraryWizard',
  reads: ['session'],
  writes: ['ui']
})
