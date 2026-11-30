/** Syncs upstream Org/Workspace governance assets into the active project via `governance.sync`. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly catalog: IMutableStore }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
      projectMap(a: {
        readonly tenant: string
        readonly workspace: string
        readonly project: string
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Applies upstream governance sync and refreshes `catalog.projectMap`. */
export async function runSyncProjectGovernance(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const activeTenant = String(s.activeTenant ?? '') || readLastTenant()
  const ws = String(s.activeWorkspace ?? '')
  const proj = String(s.activeProject ?? '')
  if (activeTenant === '' || ws === '' || proj === '') return
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(activeTenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/cmd/governance.sync`,
    payload: { apply: true }
  })) as
    | {
        readonly ok?: boolean
        readonly added?: readonly string[]
        readonly updated?: readonly string[]
        readonly error?: { readonly message?: string }
      }
    | undefined
  if (res?.ok === false) {
    writeField(
      ctx.stores.session,
      'errorMessage',
      res.error?.message ?? 'Failed to sync upstream governance assets'
    )
    return
  }
  const nextMap = await ctx.resources.catalog.projectMap({
    tenant: activeTenant,
    workspace: ws,
    project: proj
  })
  if (nextMap !== undefined) writeField(ctx.stores.catalog, 'projectMap', nextMap)
  const syncedCount = (res?.added?.length ?? 0) + (res?.updated?.length ?? 0)
  writeField(ctx.stores.session, 'errorMessage', '')
  writeField(
    ctx.stores.session,
    'statusMessage',
    `${tConsole(locale, 'project.syncGovDone')} (${syncedCount})`
  )
}

export default defineEffect({
  run: 'runSyncProjectGovernance',
  reads: ['session'],
  writes: ['session', 'catalog'],
  resources: ['catalog']
})
