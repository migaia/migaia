/** Opens a named modal dialog, clears prior validation errors, and prefills wizard/copy defaults. */
import { defineEffect } from '@migaia/part-host'
import { routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { deriveSlugFromTitle } from '../helpers/nav.ts'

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

/** Opens a named modal dialog and resets/prefills relevant dialog state. */
export async function runOpenDialog(ctx: ICtx): Promise<void> {
  const d = ctx.detail?.dialog
  if (!d) return
  ctx.stores.ui.setField('menuOpen', false)
  ctx.stores.ui.setField('tenantMenuOpen', false)
  ctx.stores.ui.setField('dialogNameError', '')
  ctx.stores.ui.setField('dialogSlugError', '')
  ctx.stores.ui.setField('advancedSlugOpen', false)
  ctx.stores.ui.setField('slugTouched', false)
  if (d === 'createProjOpen') {
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('wizardAdvancedOpen', false)
  }
  if (d === 'copyProjOpen') {
    const s = ctx.stores.session.get()
    const c = ctx.stores.catalog.get()
    const locale = s.locale === 'en' ? 'en' : 'zh'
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
    const suffix = locale === 'en' ? 'Copy' : '副本'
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
    const targetTenant = String(writable[0]?.id ?? activeTenant)
    const rawWs = Array.isArray(c.workspaces)
      ? (c.workspaces as readonly Record<string, unknown>[])
      : []
    const targetWs =
      targetTenant === activeTenant && activeWorkspace !== ''
        ? activeWorkspace
        : String(rawWs[0]?.id ?? 'main')
    ctx.stores.forms.setField('copySourceProject', activeProject)
    ctx.stores.forms.setField('copyTargetTitle', defaultTitle)
    ctx.stores.forms.setField('copyTargetProject', defaultSlug)
    ctx.stores.forms.setField('copyTargetTenant', targetTenant)
    ctx.stores.forms.setField('copyTargetWorkspace', targetWs)
    ctx.stores.ui.setField('advancedSlugOpen', true)
  }
  ctx.stores.ui.setField(d, true)
}

export default defineEffect({
  run: 'runOpenDialog',
  reads: ['session', 'catalog'],
  writes: ['ui', 'forms']
})
