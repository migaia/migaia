/** Opens a named modal dialog, clears prior validation errors, and prefills wizard/copy defaults. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'
import { INITIAL_ALIAS_ROWS } from '../helpers/wizard-config.ts'

type ICtx = {
  readonly detail?: {
    readonly value?: string
    readonly name?: string
    readonly role?: string
    readonly dialog?: string
    readonly depth?: number
  }
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
    readonly forms: IMutableStore
  }
  readonly resources?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Fetches workspaces for `tenant` via `POST /api/t/:tenant/cmd/org.listWorkspaces`. */
async function fetchTenantWorkspaces(tenant: string): Promise<readonly Record<string, unknown>[]> {
  try {
    const res = await fetch(`/api/t/${encodeURIComponent(tenant)}/cmd/org.listWorkspaces`, {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: '{}'
    })
    if (!res.ok) return []
    const body = (await res.json()) as {
      readonly output?: { readonly items?: readonly Record<string, unknown>[] }
      readonly items?: readonly Record<string, unknown>[]
    }
    const items = body.output?.items ?? body.items
    return Array.isArray(items) ? items : []
  } catch {
    return []
  }
}

/** Opens a named modal dialog and resets/prefills relevant dialog state. */
export async function runOpenDialog(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d) return
  ctx.stores.ui.setField('menuOpen', false)
  ctx.stores.ui.setField('tenantMenuOpen', false)
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('dialogWorkspaceError', '')
  ctx.stores.ui.setField('dialogError', '')
  ctx.stores.ui.setField('advancedSlugOpen', false)
  ctx.stores.ui.setField('slugTouched', false)
  if (d === 'createWsOpen') {
    ctx.stores.ui.setField('createWsStep', 1)
    ctx.stores.ui.setField('dialogScopeError', '')
    ctx.stores.forms.setField('newWorkspaceMonorepo', false)
    ctx.stores.forms.setField('newWorkspaceScope', '')
  }
  if (d === 'createWsOpen' || d === 'createProjOpen') {
    ctx.stores.ui.setField('wizardAliases', INITIAL_ALIAS_ROWS)
    ctx.stores.ui.setField('wizardRegistries', [])
    ctx.stores.ui.setField('wizardGitConfig', [])
  }
  if (d === 'createProjOpen') {
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('wizardAdvancedOpen', false)
  }
  if (d === 'copyProjOpen') {
    const s = ctx.stores.session.get()
    const c = ctx.stores.catalog.get()
    const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
    const coords = routeCoordsFromLocation()
    const activeTenant = String(coords.tenant || s.activeTenant || '')
    const activeWorkspace = String(coords.workspace || s.activeWorkspace || '')
    const activeProject = String(coords.project || s.activeProject || '')
    const rawProj = Array.isArray(c.projects)
      ? (c.projects as readonly Record<string, unknown>[])
      : []
    const projRec = rawProj.find((p) => p.id === activeProject)
    const projTitle =
      typeof projRec?.title === 'string' && projRec.title.trim() !== ''
        ? projRec.title.trim()
        : activeProject
    const suffix = tConsole(locale, 'project.copySuffix')
    const defaultTitle = projTitle !== '' ? `${projTitle} ${suffix}` : ''
    const defaultSlug = deriveSlugFromTitle(
      activeProject !== '' ? `${activeProject}-copy` : 'project-copy',
      'copy'
    )
    const rootMe = c.me as
      | ({ readonly output?: Record<string, unknown> } & Record<string, unknown>)
      | undefined
    const tenants = (rootMe?.output?.tenants ?? rootMe?.tenants ?? []) as readonly Record<
      string,
      unknown
    >[]
    const writable = tenants.filter(
      (t) => t.name !== 'Demo' && t.id !== 'demo' && t.role !== 'viewer'
    )
    let targetTenant = String(writable[0]?.id ?? activeTenant)
    let targetWorkspaces: readonly Record<string, unknown>[] = []
    for (const org of writable) {
      const orgId = String(org.id ?? '').trim()
      if (orgId === '') continue
      const list = await fetchTenantWorkspaces(orgId)
      if (list.length > 0) {
        targetTenant = orgId
        targetWorkspaces = list
        break
      }
    }
    if (targetWorkspaces.length === 0 && targetTenant !== '') {
      targetWorkspaces = await fetchTenantWorkspaces(targetTenant)
    }
    ctx.stores.catalog.setField('copyTargetWorkspaces', targetWorkspaces)
    const firstWsId = typeof targetWorkspaces[0]?.id === 'string' ? targetWorkspaces[0].id : ''
    const targetWs =
      firstWsId !== ''
        ? firstWsId
        : targetTenant === activeTenant && activeWorkspace !== ''
          ? activeWorkspace
          : ''
    ctx.stores.forms.setField('copySourceProject', activeProject)
    ctx.stores.forms.setField('copyTargetTitle', defaultTitle)
    ctx.stores.forms.setField('copyTargetProject', defaultSlug)
    ctx.stores.forms.setField('copyTargetTenant', targetTenant)
    ctx.stores.forms.setField('copyTargetWorkspace', targetWs)
  }
  ctx.stores.ui.setField(d, true)
}

export default defineEffect({
  run: 'runOpenDialog',
  reads: ['session', 'catalog'],
  writes: ['ui', 'forms', 'catalog']
})
