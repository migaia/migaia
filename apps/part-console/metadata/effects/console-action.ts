import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { tConsole } from '../messages/console.ts'

/** Valid slug format for project identifiers. */
const PROJECT_ID_PATTERN = /^[a-z0-9][a-z0-9-]*$/

/** One dynamic invite entry in `forms.inviteRows`. */
type IInviteRow = {
  readonly id: string
  readonly email: string
  readonly role: string
}

/** One dynamic preset token entry in `forms.presetFields`. */
type IPresetFieldRow = {
  readonly id: string
  readonly key: string
  readonly value: string
}

/** Store handle accepted by `runConsoleAction` (supports both built-in Store and external stores). */
type IMutableStore = {
  get(): Record<string, unknown>
  set?(next: Record<string, unknown>): void
  update?(fn: (cur: Record<string, unknown>) => Record<string, unknown>): void
  setField?(key: string, value: unknown): void
}

/** Writes one field on `store` regardless of whether it exposes `setField` or `update`. */
function writeField(store: IMutableStore, key: string, value: unknown): void {
  if (typeof store.setField === 'function') store.setField(key, value)
  else if (typeof store.update === 'function') store.update((cur) => ({ ...cur, [key]: value }))
  else if (typeof store.set === 'function') store.set({ ...store.get(), [key]: value })
}

/** Extracts `/t/:tenant/w/:workspace/p/:project` coordinates from the browser URL when present. */
function routeCoordsFromLocation(): {
  readonly tenant?: string
  readonly workspace?: string
  readonly project?: string
} {
  /** Browser pathname when running in a window environment. */
  const pathname = typeof globalThis.location === 'object' ? globalThis.location.pathname : ''
  /** Route segment match. */
  const match = /^\/t\/([^/]+)(?:\/w\/([^/]+)(?:\/p\/([^/]+))?)?/.exec(pathname)
  if (match === null) return {}
  return {
    ...(match[1] ? { tenant: decodeURIComponent(match[1]) } : {}),
    ...(match[2] ? { workspace: decodeURIComponent(match[2]) } : {}),
    ...(match[3] ? { project: decodeURIComponent(match[3]) } : {})
  }
}

/**
 * Tenant, member invite, workspace, project, copy, preset, library, layout/view toggle, dynamic
 * form list, and delivery mutations.
 */
export async function runConsoleAction(
  ctx: IProjectEffectContext<'console-action'>
): Promise<void> {
  /** Session and forms store handles with flexible field writer. */
  const sessionStore = ctx.stores.session as unknown as IMutableStore
  const formsStore = ctx.stores.forms as unknown as IMutableStore
  /** Detail payload from event dispatch or validated form submit callback. */
  const detailObj = (ctx.detail ?? {}) as {
    readonly action?: string
    readonly mode?: string
    readonly rowId?: string
    readonly fieldId?: string
    readonly newProjectId?: unknown
  }
  /** Requested action discriminator. */
  const action =
    detailObj.action !== undefined
      ? String(detailObj.action)
      : 'newProjectId' in detailObj
        ? 'create-project'
        : ''
  /** Session snapshot. */
  const s = sessionStore.get()
  /** Form snapshot. */
  const f = formsStore.get()
  /** Fallback route coordinates from the current browser pathname. */
  const routeCoords = routeCoordsFromLocation()
  /** Active UI locale for localized feedback messages. */
  const locale = String(s.locale ?? 'zh')
  /** Active tenant, workspace, and project ids. */
  const activeTenant = String(s.activeTenant || routeCoords.tenant || '')
  const activeWorkspace = String(s.activeWorkspace || routeCoords.workspace || '')
  const activeProject = String(s.activeProject || routeCoords.project || '')
  /** Tenant URL prefix. */
  const tBase = `/api/t/${encodeURIComponent(activeTenant)}`
  /** Workspace URL prefix. */
  const wBase = `${tBase}/w/${encodeURIComponent(activeWorkspace)}`

  if (action === 'toggle-layout') {
    const next =
      detailObj.mode ??
      (s.layoutMode === 'grid' ? 'list' : s.layoutMode === 'list' ? 'split' : 'grid')
    writeField(sessionStore, 'layoutMode', next)
    writeField(sessionStore, 'gridColumns', next === 'grid' ? 3 : next === 'split' ? 2 : 1)
    writeField(sessionStore, 'stackDirection', next === 'list' ? 'column' : 'row')
    return
  }
  if (action === 'toggle-view') {
    const next = detailObj.mode ?? (s.viewMode === 'table' ? 'preview' : 'table')
    writeField(sessionStore, 'viewMode', next)
    return
  }
  if (action === 'toggle-advanced') {
    writeField(sessionStore, 'showAdvanced', !s.showAdvanced)
    return
  }
  if (action === 'add-invite-row') {
    const rows = Array.isArray(f.inviteRows) ? (f.inviteRows as IInviteRow[]) : []
    writeField(formsStore, 'inviteRows', [
      ...rows,
      { id: `invite-${rows.length + 1}`, email: '', role: 'member' }
    ])
    return
  }
  if (action === 'remove-invite-row') {
    const rows = Array.isArray(f.inviteRows) ? (f.inviteRows as IInviteRow[]) : []
    writeField(formsStore, 'inviteRows', rows.length > 1 ? rows.slice(0, -1) : rows)
    return
  }
  if (action === 'add-preset-field') {
    const fields = Array.isArray(f.presetFields) ? (f.presetFields as IPresetFieldRow[]) : []
    writeField(formsStore, 'presetFields', [
      ...fields,
      { id: `token-${fields.length + 1}`, key: `token${fields.length + 1}`, value: '' }
    ])
    return
  }
  if (action === 'remove-preset-field') {
    const fields = Array.isArray(f.presetFields) ? (f.presetFields as IPresetFieldRow[]) : []
    writeField(formsStore, 'presetFields', fields.length > 1 ? fields.slice(0, -1) : fields)
    return
  }
  if (action === 'create-tenant') {
    /** Catalog tenant creation response. */
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.createTenant',
      payload: { name: String(f.newTenantName ?? '') }
    })) as { readonly output?: { readonly tenant?: { readonly id?: string } } }
    if (res?.output?.tenant?.id) {
      writeField(sessionStore, 'activeTenant', res.output.tenant.id)
    }
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'tenant.created'))
    return
  }
  if (action === 'rename-tenant') {
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.renameTenant`,
      payload: { name: String(f.renameTenantName ?? '') }
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'tenant.renamed'))
    return
  }
  if (action === 'invite-member') {
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.inviteMember`,
      payload: { email: String(f.inviteEmail ?? ''), role: String(f.inviteRole ?? 'member') }
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'member.invited'))
    return
  }
  if (action === 'create-workspace') {
    /** Workspace id being created. */
    const wsId = String(f.newWorkspaceId ?? '')
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.createWorkspace`,
      payload: { id: wsId, title: String(f.newWorkspaceTitle || wsId) }
    })
    if (wsId !== '') writeField(sessionStore, 'activeWorkspace', wsId)
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'workspace.created'))
    return
  }
  if (action === 'create-project') {
    const pid = String(f.newProjectId ?? '').trim()
    if (!PROJECT_ID_PATTERN.test(pid)) {
      writeField(formsStore, 'projectIdError', tConsole(locale, 'project.errInvalidSlug'))
      return
    }
    writeField(formsStore, 'projectIdError', '')
    await ctx.resources.catalog.mutate({
      path: `${wBase}/cmd/org.createProject`,
      payload: {
        id: pid,
        title: String(f.newProjectTitle || pid)
      }
    })
    writeField(sessionStore, 'activeProject', pid)
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'project.created'))
    return
  }
  if (action === 'copy-project') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(String(f.copySourceProject || activeProject))}/copy`,
      payload: {
        name: String(f.copyTargetProject ?? ''),
        title: String(f.copyTargetTitle || f.copyTargetProject || ''),
        workspace: activeWorkspace
      }
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'project.copied'))
    return
  }
  if (action === 'create-preset') {
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/preset.create`,
      payload: {
        id: String(f.presetId ?? ''),
        name: String(f.presetName ?? ''),
        style: String(f.presetStyle ?? ''),
        baseColor: String(f.presetBaseColor ?? ''),
        radius: String(f.presetRadius ?? ''),
        tokens: Array.isArray(f.presetFields) ? f.presetFields : []
      }
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'preset.created'))
    return
  }
  if (action === 'create-library') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/cmd/org.createProject`,
      payload: {
        id: String(f.newLibraryId ?? ''),
        title: String(f.newLibraryId ?? ''),
        kind: 'library',
        scope: String(f.newLibraryScope ?? 'tenant')
      }
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'material.created'))
    return
  }
  if (action === 'enqueue-build') {
    /** Build response from isolated build endpoint. */
    const buildRes = (await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(activeProject)}/builds`,
      payload: {}
    })) as { readonly build?: { readonly id?: string } }
    if (buildRes?.build?.id) {
      await ctx.resources.catalog.mutate({
        path: `${wBase}/p/${encodeURIComponent(activeProject)}/env/dev/publish`,
        payload: { buildId: buildRes.build.id }
      })
    }
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'delivery.buildQueued'))
    return
  }
  if (action === 'promote-env') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(activeProject)}/env/${encodeURIComponent(String(f.promoteToEnv || 'prod'))}/promote`,
      payload: { from: String(f.promoteFromEnv || 'dev') }
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'delivery.promoted'))
    return
  }
  if (action === 'rollback-env') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(activeProject)}/env/${encodeURIComponent(String(f.rollbackEnv || 'prod'))}/rollback`,
      payload: {}
    })
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'delivery.rolledBack'))
    return
  }
  if (action === 'save-version') {
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'history.saved'))
    return
  }
  if (action === 'restore-version') {
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'history.restored'))
    return
  }
  if (action === 'upload-asset') {
    writeField(sessionStore, 'statusMessage', tConsole(locale, 'assets.uploaded'))
  }
}

export default defineEffect({
  run: 'runConsoleAction',
  reads: ['session', 'forms'],
  writes: ['session', 'forms'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
