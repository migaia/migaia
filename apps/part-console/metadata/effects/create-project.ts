/**
 * Creates a new project via `org.createProject` and applies its scaffold via
 * `project.applyScaffold`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  failAction,
  parseCustomScripts,
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { sendInDialog } from '../helpers/dialog-send.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { navigateTo, SLUG_PATTERN } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'
import {
  NEW_WORKSPACE,
  resolveWizardWorkspace,
  workspaceIdsOf
} from '../helpers/wizard-workspace.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly forms: IMutableStore
    readonly ui: IMutableStore
    readonly catalog: IMutableStore
  }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  readonly detail?: Readonly<Record<string, unknown>>
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Validates project slug, creates the project, and applies preset scaffold options. */
export async function runCreateProject(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  /** Workspace the project goes into; created first when the wizard names a new one. */
  const workspace = await ensureWizardWorkspace(ctx, tenant, String(coords.workspace ?? ''), locale)
  if (workspace === undefined) return
  const wBase = `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`
  const pid = String(f.newProjectId ?? '').trim()
  if (!SLUG_PATTERN.test(pid)) {
    ctx.stores.forms.setField('projectIdError', tConsole(locale, 'project.errInvalidSlug'))
    return
  }
  ctx.stores.forms.setField('projectIdError', '')
  const preset = String(f.newProjectPreset ?? '').trim()
  /** Service answer; `undefined` when refused (shown inside the dialog). */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `${wBase}/cmd/org.createProject`,
    {
      id: pid,
      title: String(f.newProjectTitle || pid),
      ...(preset !== '' ? { preset } : {})
    },
    locale
  )
  if (res === undefined) return
  const projectKind = String(ctx.stores.ui.get().newProjectKind || 'app')
  const rawScope = String(f.newProjectScope ?? '')
    .trim()
    .replace(/^@+/, '')
  const repository = String(f.newProjectRepoUrl ?? '').trim()
  const customScripts = parseCustomScripts(String(f.newProjectCustomScript ?? ''))
  /** Scaffold answer; a refusal leaves the created project without its starter files. */
  const scaffold = (await ctx.resources.catalog.mutate({
    path: `${wBase}/p/${encodeURIComponent(pid)}/cmd/project.applyScaffold`,
    payload: {
      presetId: preset || 'nova-zinc',
      projectKind,
      ...(rawScope !== '' ? { packageScope: rawScope } : {}),
      themeStrategy: {
        mode: String(f.newProjectThemeMode || 'hybrid'),
        entryCss: String(f.newProjectEntryCss || 'root.css')
      },
      private: projectKind !== 'library' && projectKind !== 'lib',
      sideEffects: false,
      ...(repository !== '' ? { repository } : {}),
      ...(Object.keys(customScripts).length > 0 ? { customScripts } : {}),
      ...toolchainPayload(f)
    }
  })) as Parameters<typeof localizeCatalogError>[0]
  ctx.stores.session.setField('activeProject', pid)
  if (tenant !== '' && workspace !== '') {
    navigateTo(
      `/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}/p/${encodeURIComponent(pid)}`,
      { preserveStatus: true }
    )
  }
  if (scaffold === undefined || scaffold?.ok === false) {
    failAction(
      ctx.stores.session,
      `${tConsole(locale, 'project.scaffoldFailed')} ${localizeCatalogError(scaffold, locale) ?? ''}`
    )
    return
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'project.created'))
}

/**
 * Workspace id the wizard creates the project in. For a new workspace, creates it first through
 * `org.createWorkspace` (the refusal shows inside the dialog, answering `undefined`) and selects
 * it, so a retry after a later refusal reuses it instead of creating it again.
 */
async function ensureWizardWorkspace(
  ctx: ICtx,
  tenant: string,
  openWorkspace: string,
  locale: string
): Promise<string | undefined> {
  /** Form values. */
  const f = ctx.stores.forms.get()
  /** Chosen target. */
  const target = resolveWizardWorkspace(
    f.newProjectWorkspace,
    openWorkspace,
    workspaceIdsOf(ctx.stores.catalog.get().workspaces)
  )
  if (target !== NEW_WORKSPACE) return target
  /** Field errors validation left on the new workspace. */
  const ui = ctx.stores.ui.get()
  if (String(ui.dialogWsNameError ?? '') !== '' || String(ui.dialogWsSlugError ?? '') !== '')
    return undefined
  /** New workspace identifier and name, as validated. */
  const id = String(f.newProjectWorkspaceId ?? '').trim()
  const title = String(f.newProjectWorkspaceTitle ?? '').trim()
  /** Service answer; `undefined` when refused. */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `/api/t/${encodeURIComponent(tenant)}/cmd/org.createWorkspace`,
    { id, title: title || id },
    locale
  )
  if (res === undefined) return undefined
  ctx.stores.forms.setField('newProjectWorkspace', id)
  ctx.stores.session.setField('activeWorkspace', id)
  return id
}

/**
 * Toolchain part of the scaffold payload from the wizard's toolchain step: package manager, oxlint
 * and oxfmt switches, and the one path alias when its pattern is filled (target `./*` when left
 * empty).
 */
function toolchainPayload(f: Readonly<Record<string, unknown>>): Record<string, unknown> {
  /** Alias pattern and target. */
  const pattern = String(f.newProjectAliasPattern ?? '').trim()
  const target = String(f.newProjectAliasTarget ?? '').trim() || './*'
  return {
    packageManager: String(f.newProjectPackageManager || 'pnpm'),
    lint: f.newProjectLint !== false,
    format: f.newProjectFormat !== false,
    ...(pattern !== '' ? { pathAliases: { [pattern]: target } } : {})
  }
}

export default defineEffect({
  run: 'runCreateProject',
  reads: ['session', 'forms', 'ui', 'catalog'],
  writes: ['session', 'forms', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
