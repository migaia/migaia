/** Commits 3-way `governance.sync` with user-chosen per-file `decisions` (`accept` | `skip`). */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { readLastTenant } from '../helpers/nav.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { tConsole } from '../messages/console.ts'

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

/** Applies `governance.sync` with `{ apply: true, decisions }` and refreshes `projectMap`. */
export async function runConfirmSyncGovernance(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const u = ctx.stores.ui.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(s.activeTenant ?? '') || readLastTenant()
  const ws = String(s.activeWorkspace ?? '')
  const proj = String(s.activeProject ?? '')
  if (tenant === '' || ws === '' || proj === '') return
  const decisions = (u.syncDecisions as Record<string, 'accept' | 'skip'> | undefined) ?? {}
  const res = (await ctx.resources.catalog.mutate({
    path: `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(ws)}/p/${encodeURIComponent(proj)}/cmd/governance.sync`,
    payload: { apply: true, decisions }
  })) as
    | {
        readonly ok?: boolean
        readonly added?: readonly string[]
        readonly updated?: readonly string[]
        readonly output?: {
          readonly added?: readonly string[]
          readonly updated?: readonly string[]
        }
        readonly error?: { readonly message?: string }
      }
    | undefined
  if (res?.ok === false) {
    ctx.stores.session.setField('errorMessage', localizeCatalogError(res, locale) ?? '')
    return
  }
  const body = res?.output ?? res
  const nextMap = await ctx.resources.catalog.projectMap({ tenant, workspace: ws, project: proj })
  if (nextMap !== undefined) ctx.stores.catalog.setField('projectMap', nextMap)
  ctx.stores.ui.setField('syncConflictOpen', false)
  ctx.stores.ui.setField('syncConflicts', [])
  const count = (body?.added?.length ?? 0) + (body?.updated?.length ?? 0)
  ctx.stores.session.setField('errorMessage', '')
  ctx.stores.session.setField(
    'statusMessage',
    `${tConsole(locale, 'project.syncGovDone')} (${count})`
  )
}

export default defineEffect({
  run: 'runConfirmSyncGovernance',
  reads: ['session', 'ui'],
  writes: ['session', 'ui', 'catalog'],
  resources: ['catalog']
})
