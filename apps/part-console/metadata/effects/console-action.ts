import { defineEffect } from '@migaia/part-host'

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

/**
 * Tenant, member invite, workspace, project, copy, preset, library, layout/view toggle, dynamic
 * form list, and delivery mutations (PF4-PF8 + R4/R5/R6/R11/R12).
 */
export async function runConsoleAction(ctx: {
  readonly detail?: unknown
  readonly stores: {
    readonly session: {
      get(): Record<string, unknown>
      setField(key: string, value: unknown): void
    }
    readonly forms: {
      get(): Record<string, unknown>
      setField(key: string, value: unknown): void
    }
  }
  readonly resources: {
    readonly catalog: {
      mutate(args: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
}): Promise<void> {
  /** Detail payload from event dispatch or validated `FormRuntime.submit(values)` callback. */
  const detailObj = (ctx.detail ?? {}) as {
    readonly action?: string
    readonly mode?: string
    readonly rowId?: string
    readonly fieldId?: string
    readonly newProjectId?: unknown
  }
  /**
   * Requested action discriminator (infers `'create-project'` for validated `project-form`
   * submits).
   */
  const action =
    detailObj.action !== undefined
      ? String(detailObj.action)
      : 'newProjectId' in detailObj
        ? 'create-project'
        : ''
  /** Session snapshot. */
  const s = ctx.stores.session.get()
  /** Form snapshot. */
  const f = ctx.stores.forms.get()
  /** Tenant URL prefix. */
  const tBase = `/api/t/${encodeURIComponent(String(s.activeTenant ?? ''))}`
  /** Workspace URL prefix. */
  const wBase = `${tBase}/w/${encodeURIComponent(String(s.activeWorkspace ?? ''))}`

  if (action === 'toggle-layout') {
    /** Next layout mode cycling `grid` -> `list` -> `split` -> `grid`. */
    const next =
      detailObj.mode ??
      (s.layoutMode === 'grid' ? 'list' : s.layoutMode === 'list' ? 'split' : 'grid')
    ctx.stores.session.setField('layoutMode', next)
    ctx.stores.session.setField('gridColumns', next === 'grid' ? 3 : next === 'split' ? 2 : 1)
    ctx.stores.session.setField('stackDirection', next === 'list' ? 'column' : 'row')
    return
  }
  if (action === 'toggle-view') {
    /** Next component view mode (`table` <-> `preview`). */
    const next = detailObj.mode ?? (s.viewMode === 'table' ? 'preview' : 'table')
    ctx.stores.session.setField('viewMode', next)
    return
  }
  if (action === 'toggle-advanced') {
    ctx.stores.session.setField('showAdvanced', !s.showAdvanced)
    return
  }
  if (action === 'add-invite-row') {
    /** Existing invite rows. */
    const rows = Array.isArray(f.inviteRows) ? (f.inviteRows as readonly IInviteRow[]) : []
    ctx.stores.forms.setField('inviteRows', [
      ...rows,
      {
        id: `invite-${rows.length + 1}`,
        email: String(f.inviteEmail ?? ''),
        role: String(f.inviteRole ?? 'member')
      }
    ])
    return
  }
  if (action === 'remove-invite-row') {
    /** Existing invite rows. */
    const rows = Array.isArray(f.inviteRows) ? (f.inviteRows as readonly IInviteRow[]) : []
    /** Target row id to remove (defaults to last row). */
    const targetId = detailObj.rowId ?? rows[rows.length - 1]?.id
    ctx.stores.forms.setField(
      'inviteRows',
      rows.filter((row) => row.id !== targetId)
    )
    return
  }
  if (action === 'add-preset-field') {
    /** Existing preset token rows. */
    const fields = Array.isArray(f.presetFields)
      ? (f.presetFields as readonly IPresetFieldRow[])
      : []
    ctx.stores.forms.setField('presetFields', [
      ...fields,
      { id: `token-${fields.length + 1}`, key: 'accent', value: 'zinc' }
    ])
    return
  }
  if (action === 'remove-preset-field') {
    /** Existing preset token rows. */
    const fields = Array.isArray(f.presetFields)
      ? (f.presetFields as readonly IPresetFieldRow[])
      : []
    /** Target token row id to remove (defaults to last row). */
    const targetId = detailObj.fieldId ?? fields[fields.length - 1]?.id
    ctx.stores.forms.setField(
      'presetFields',
      fields.filter((field) => field.id !== targetId)
    )
    return
  }
  if (action === 'create-tenant') {
    await ctx.resources.catalog.mutate({
      path: '/api/cmd/org.createTenant',
      payload: { name: String(f.newTenantName ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'tenant-created')
    return
  }
  if (action === 'rename-tenant') {
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.renameTenant`,
      payload: { name: String(f.renameTenantName ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'tenant-renamed')
    return
  }
  if (action === 'invite-member') {
    /** Dynamic invite rows collected in the form. */
    const rows = Array.isArray(f.inviteRows) ? (f.inviteRows as readonly IInviteRow[]) : []
    /** Effective invites payload merging dynamic rows and quick input. */
    const invites = rows.some((r) => r.email.length > 0)
      ? rows.filter((r) => r.email.length > 0).map((r) => ({ email: r.email, role: r.role }))
      : [{ email: String(f.inviteEmail ?? ''), role: String(f.inviteRole ?? 'member') }]
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.invite`,
      payload: { invites }
    })
    ctx.stores.session.setField('statusMessage', 'member-invited')
    return
  }
  if (action === 'create-workspace') {
    await ctx.resources.catalog.mutate({
      path: `${tBase}/cmd/org.createWorkspace`,
      payload: { id: String(f.newWorkspaceId ?? ''), title: String(f.newWorkspaceTitle ?? '') }
    })
    ctx.stores.session.setField('statusMessage', 'workspace-created')
    return
  }
  if (action === 'create-project') {
    /** Trimmed project id validated before dispatch. */
    const projectId = String(f.newProjectId ?? '').trim()
    if (!PROJECT_ID_PATTERN.test(projectId)) {
      ctx.stores.forms.setField('projectIdError', 'Project ID must match ^[a-z0-9][a-z0-9-]*$')
      ctx.stores.session.setField('errorMessage', 'Invalid project ID')
      return
    }
    ctx.stores.forms.setField('projectIdError', '')
    ctx.stores.session.setField('errorMessage', '')
    await ctx.resources.catalog.mutate({
      path: `${wBase}/cmd/org.createProject`,
      payload: {
        id: projectId,
        title: String(f.newProjectTitle ?? ''),
        preset: String(f.newProjectPreset ?? 'nova-zinc')
      }
    })
    ctx.stores.session.setField('statusMessage', 'project-created')
    return
  }
  if (action === 'copy-project') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(String(f.copySourceProject ?? ''))}/copy`,
      payload: {
        name: String(f.copyTargetProject ?? ''),
        title: String(f.copyTargetTitle ?? ''),
        workspace: String(s.activeWorkspace ?? '')
      }
    })
    ctx.stores.session.setField('statusMessage', 'project-copied')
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
    ctx.stores.session.setField('statusMessage', 'preset-created')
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
    ctx.stores.session.setField('statusMessage', 'library-created')
    return
  }
  if (action === 'enqueue-build') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(String(s.activeProject ?? ''))}/builds`,
      payload: {}
    })
    ctx.stores.session.setField('statusMessage', 'build-queued')
    return
  }
  if (action === 'promote-env') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(String(s.activeProject ?? ''))}/env/${encodeURIComponent(String(f.promoteToEnv ?? 'prod'))}/promote`,
      payload: { from: String(f.promoteFromEnv ?? 'dev') }
    })
    ctx.stores.session.setField('statusMessage', 'env-promoted')
    return
  }
  if (action === 'rollback-env') {
    await ctx.resources.catalog.mutate({
      path: `${wBase}/p/${encodeURIComponent(String(s.activeProject ?? ''))}/env/${encodeURIComponent(String(f.rollbackEnv ?? 'dev'))}/rollback`,
      payload: {}
    })
    ctx.stores.session.setField('statusMessage', 'env-rolled-back')
  }
}

export default defineEffect({
  run: 'runConsoleAction',
  reads: ['session', 'forms'],
  writes: ['session', 'forms'],
  resources: ['catalog']
})
