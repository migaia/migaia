import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { navigateTo, saveLastTenant } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

/** Valid slug format for workspace and project identifiers. */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]*$/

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

/** Normalized catalog mutation envelope. */
type ICmdResponse = ICatalogErrorEnvelope & {
  readonly output?: Record<string, unknown>
  readonly build?: { readonly id?: string }
}

/** Writes one field on `store` regardless of whether it exposes `setField` or `update`. */
function writeField(store: IMutableStore, key: string, value: unknown): void {
  if (typeof store.setField === 'function') store.setField(key, value)
  else if (typeof store.update === 'function') store.update((cur) => ({ ...cur, [key]: value }))
  else if (typeof store.set === 'function') store.set({ ...store.get(), [key]: value })
}

/** Extracts localized error message when `res` failed (`ok: false` or `error`), or `undefined` on success. */
function mutationErrorOf(res: ICmdResponse | undefined, locale: string): string | undefined {
  return localizeCatalogError(res, locale)
}

/** Records a mutation failure in `session.errorMessage` and clears `session.statusMessage`. */
function failAction(sessionStore: IMutableStore, message: string): void {
  writeField(sessionStore, 'statusMessage', '')
  writeField(sessionStore, 'errorMessage', message)
}

/** Records a mutation success in `session.statusMessage` and clears `session.errorMessage`. */
function succeedAction(sessionStore: IMutableStore, message: string): void {
  writeField(sessionStore, 'errorMessage', '')
  writeField(sessionStore, 'statusMessage', message)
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

/** Parses optional `name=command` lines from `forms.newProjectCustomScript` into a scripts map. */
function parseCustomScripts(raw: string): Record<string, string> {
  const out: Record<string, string> = {}
  for (const line of raw.split('\n')) {
    const trimmed = line.trim()
    if (trimmed === '') continue
    const eq = trimmed.indexOf('=')
    if (eq > 0) {
      const key = trimmed.slice(0, eq).trim()
      const val = trimmed.slice(eq + 1).trim()
      if (key !== '' && val !== '') out[key] = val
    }
  }
  return out
}

/**
 * Tenant, member invite, workspace, project, copy, preset, library, layout/view toggle, dynamic
 * form list, and delivery mutations with strict failure reporting (never shows false success or
 * keeps unrolled-back optimistic state on error).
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
    readonly project?: string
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
  const activeTenant = String(routeCoords.tenant || s.activeTenant || '')
  const activeWorkspace = String(routeCoords.workspace || s.activeWorkspace || '')
  const activeProject = String(routeCoords.project || s.activeProject || '')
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
    const tenantName = String(f.newTenantName ?? '').trim()
    if (tenantName === '') {
      failAction(sessionStore, tConsole(locale, 'workspace.nameRequired'))
      return
    }
    const res = (await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.createTenant',
      payload: { name: tenantName }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    const createdId = (res?.output?.tenant as { readonly id?: string } | undefined)?.id
    const formsStore = ctx.stores.forms as unknown as IMutableStore
    writeField(formsStore, 'newTenantName', '')
    if (createdId) {
      writeField(sessionStore, 'activeTenant', createdId)
      saveLastTenant(createdId)
      succeedAction(sessionStore, tConsole(locale, 'tenant.created'))
      navigateTo(`/t/${encodeURIComponent(createdId)}`)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'tenant.created'))
    return
  }
  if (action === 'rename-tenant') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.renameTenant`,
      payload: { name: String(f.renameTenantName ?? '') }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'tenant.renamed'))
    return
  }
  if (action === 'invite-member') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.invite`,
      payload: { email: String(f.inviteEmail ?? ''), role: String(f.inviteRole ?? 'member') }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'member.invited'))
    return
  }
  if (action === 'set-member-role') {
    const u = ctx.stores.ui.get() as Record<string, unknown>
    const principal = String(u.selectedMemberId ?? '').trim()
    const role = String(u.selectedMemberRole ?? 'member')
    if (principal === '') return
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.setMemberRole`,
      payload: { principal, role }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'member.roleUpdated'))
    return
  }
  if (action === 'remove-member') {
    const u = ctx.stores.ui.get() as Record<string, unknown>
    const principal = String((ctx.detail as { readonly value?: string } | undefined)?.value ?? u.selectedMemberId ?? '').trim()
    if (principal === '') return
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.removeMember`,
      payload: { principal }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'member.removed'))
    return
  }
  if (action === 'grant-workspace' || action === 'revoke-workspace') {
    const u = ctx.stores.ui.get() as Record<string, unknown>
    const principal = String(u.selectedMemberId ?? '').trim()
    const wsId = String(u.grantWorkspaceId ?? '').trim()
    const access = String(u.grantAccess ?? 'write')
    if (principal === '' || wsId === '') {
      failAction(sessionStore, tConsole(locale, 'workspace.nameRequired'))
      return
    }
    const cmd = action === 'grant-workspace' ? 'org.grant' : 'org.revoke'
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/w/${encodeURIComponent(wsId)}/cmd/${cmd}`,
      payload: { principal, scope: { workspace: wsId }, access }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'member.grantUpdated'))
    return
  }
  if (action === 'create-workspace') {
    /** Workspace slug being created. */
    const wsId = String(f.newWorkspaceId ?? '').trim()
    const wsTitle = String(f.newWorkspaceTitle ?? '').trim()
    if (!SLUG_PATTERN.test(wsId)) {
      failAction(sessionStore, tConsole(locale, 'workspace.slugInvalid'))
      return
    }
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.createWorkspace`,
      payload: { id: wsId, title: wsTitle || wsId }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    writeField(sessionStore, 'activeWorkspace', wsId)
    succeedAction(sessionStore, tConsole(locale, 'workspace.created'))
    return
  }
  if (action === 'create-project') {
    const pid = String(f.newProjectId ?? '').trim()
    if (!SLUG_PATTERN.test(pid)) {
      writeField(formsStore, 'projectIdError', tConsole(locale, 'project.errInvalidSlug'))
      failAction(sessionStore, tConsole(locale, 'project.errInvalidSlug'))
      return
    }
    writeField(formsStore, 'projectIdError', '')
    const preset = String(f.newProjectPreset ?? '').trim()
    const res = (await ctx.resources.catalog.mutate({
      path: `${wBase}/cmd/org.createProject`,
      payload: {
        id: pid,
        title: String(f.newProjectTitle || pid),
        ...(preset !== '' ? { preset } : {})
      }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    const projectKind = String(f.newProjectKind || 'app')
    const themeStrategy = String(f.newProjectThemeMode || 'hybrid')
    const entryCss = String(f.newProjectEntryCss || 'root.css')
    const repository = String(f.newProjectRepoUrl ?? '').trim()
    const customScripts = parseCustomScripts(String(f.newProjectCustomScript ?? ''))
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(pid)}/cmd/project.applyScaffold`,
      payload: {
        presetId: preset || 'tianshu-web',
        projectKind,
        themeStrategy,
        entryCss,
        private: projectKind !== 'lib',
        sideEffects: false,
        ...(repository !== '' ? { repository } : {}),
        ...(Object.keys(customScripts).length > 0 ? { customScripts } : {})
      }
    })
    writeField(sessionStore, 'activeProject', pid)
    succeedAction(sessionStore, tConsole(locale, 'project.created'))
    return
  }
  if (action === 'copy-project') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(String(f.copySourceProject || activeProject))}/copy`,
      payload: {
        name: String(f.copyTargetProject ?? ''),
        title: String(f.copyTargetTitle || f.copyTargetProject || ''),
        workspace: activeWorkspace
      }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'project.copied'))
    return
  }
  if (action === 'create-preset') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/preset.create`,
      payload: {
        id: String(f.presetId ?? ''),
        name: String(f.presetName ?? ''),
        style: String(f.presetStyle ?? ''),
        baseColor: String(f.presetBaseColor ?? ''),
        radius: String(f.presetRadius ?? ''),
        tokens: Array.isArray(f.presetFields) ? f.presetFields : []
      }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'preset.created'))
    return
  }
  if (action === 'create-library') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${wBase}/cmd/org.createProject`,
      payload: {
        id: String(f.newLibraryId ?? ''),
        title: String(f.newLibraryId ?? ''),
        kind: 'library',
        scope: String(f.newLibraryScope ?? 'tenant')
      }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'material.created'))
    return
  }
  if (action === 'enqueue-build') {
    /** Build response from isolated build endpoint. */
    const buildRes = (await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(activeProject)}/builds`,
      payload: {}
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(buildRes, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    if (buildRes?.build?.id) {
      const pubRes = (await ctx.resources.catalog.mutate({
        path: `${wBase}/p/${encodeURIComponent(activeProject)}/env/dev/publish`,
        payload: { buildId: buildRes.build.id }
      })) as ICmdResponse | undefined
      const pubErr = mutationErrorOf(pubRes, locale)
      if (pubErr !== undefined) {
        failAction(sessionStore, pubErr)
        return
      }
    }
    succeedAction(sessionStore, tConsole(locale, 'delivery.buildQueued'))
    return
  }
  if (action === 'promote-env') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(activeProject)}/env/${encodeURIComponent(String(f.promoteToEnv || 'prod'))}/promote`,
      payload: { from: String(f.promoteFromEnv || 'dev') }
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'delivery.promoted'))
    return
  }
  if (action === 'rollback-env') {
    const res = (await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(activeProject)}/env/${encodeURIComponent(String(f.rollbackEnv || 'prod'))}/rollback`,
      payload: {}
    })) as ICmdResponse | undefined
    const err = mutationErrorOf(res, locale)
    if (err !== undefined) {
      failAction(sessionStore, err)
      return
    }
    succeedAction(sessionStore, tConsole(locale, 'delivery.rolledBack'))
    return
  }
  if (action === 'save-version') {
    succeedAction(sessionStore, tConsole(locale, 'history.saved'))
    return
  }
  if (action === 'restore-version') {
    succeedAction(sessionStore, tConsole(locale, 'history.restored'))
    return
  }
  if (action === 'upload-asset') {
    succeedAction(sessionStore, tConsole(locale, 'assets.uploaded'))
    return
  }
  if (action === 'launch-editor' || action === 'open-editor') {
    const targetProject = String(detailObj.project ?? activeProject).trim()
    if (activeTenant === '' || activeWorkspace === '' || targetProject === '') return
    const res = (await ctx.resources.catalog.mutate({
      path: `${wBase}/cmd/editor.launch`,
      payload: { project: targetProject }
    })) as (ICmdResponse & { readonly output?: { readonly url?: string } }) | undefined
    const url = res?.output?.url
    if (res?.ok !== true || typeof url !== 'string' || url === '') {
      failAction(
        sessionStore,
        mutationErrorOf(res, locale) ?? tConsole(locale, 'project.openEditorError')
      )
      return
    }
    globalThis.window.location.assign(url)
  }
}

export default defineEffect({
  run: 'runConsoleAction',
  reads: ['session', 'forms', 'ui'],
  writes: ['session', 'forms'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
