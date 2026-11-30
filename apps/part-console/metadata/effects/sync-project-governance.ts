/** Runs 3-way `governance.sync` dry-run first; opens conflict review dialog if conflicts exist. */
import { defineEffect } from '@migaia/part-host'
import { writeField, type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ISyncRes = {
  readonly ok?: boolean
  readonly conflicts?: readonly Record<string, unknown>[]
  readonly locked?: readonly string[]
  readonly added?: readonly string[]
  readonly updated?: readonly string[]
  readonly output?: ISyncRes
  readonly error?: { readonly message?: string }
}

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
  }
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

/**
 * Runs `governance.sync` dry-run; opens conflict dialog when conflicts exist, else applies
 * immediately.
 */
export async function runSyncProjectGovernance(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const locale = s.locale === 'en' ? 'en' : 'zh'
  const tenant = String(s.activeTenant ?? '') || readLastTenant()
  const ws = String(s.activeWorkspace ?? '')
  const proj = String(s.activeProject ?? '')
  if (tenant === '' || ws === '' || proj === '') return
  const path = `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/cmd/governance.sync`
  const dry = (await ctx.resources.catalog.mutate({ path, payload: { dryRun: true } })) as
    | ISyncRes
    | undefined
  if (dry?.ok === false) {
    writeField(
      ctx.stores.session,
      'errorMessage',
      dry.error?.message ?? 'Failed to sync upstream governance assets'
    )
    return
  }
  const body = dry?.output ?? dry
  const conflicts = Array.isArray(body?.conflicts) ? body.conflicts : []
  const locked = Array.isArray(body?.locked) ? body.locked : []
  if (conflicts.length > 0) {
    const decisions: Record<string, 'accept' | 'skip'> = {}
    for (const c of conflicts) {
      const p = typeof c.path === 'string' ? c.path : ''
      if (p !== '') decisions[p] = 'skip'
    }
    writeField(ctx.stores.ui, 'syncConflicts', conflicts)
    writeField(ctx.stores.ui, 'syncLockedVersions', locked)
    writeField(ctx.stores.ui, 'syncDecisions', decisions)
    writeField(ctx.stores.ui, 'syncConflictOpen', true)
    return
  }
  const applied = (await ctx.resources.catalog.mutate({ path, payload: { apply: true } })) as
    | ISyncRes
    | undefined
  if (applied?.ok === false) {
    writeField(
      ctx.stores.session,
      'errorMessage',
      applied.error?.message ?? 'Failed to sync upstream governance assets'
    )
    return
  }
  const ab = applied?.output ?? applied
  const nextMap = await ctx.resources.catalog.projectMap({ tenant, workspace: ws, project: proj })
  if (nextMap !== undefined) writeField(ctx.stores.catalog, 'projectMap', nextMap)
  const count = (ab?.added?.length ?? 0) + (ab?.updated?.length ?? 0)
  writeField(ctx.stores.session, 'errorMessage', '')
  writeField(
    ctx.stores.session,
    'statusMessage',
    `${tConsole(locale, 'project.syncGovDone')} (${count})`
  )
}

export default defineEffect({
  run: 'runSyncProjectGovernance',
  reads: ['session'],
  writes: ['session', 'ui', 'catalog'],
  resources: ['catalog']
})
