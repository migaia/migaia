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
import { navigateTo } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
  }
  readonly resources: {
    readonly catalog: {
      mutate(a: {
        readonly path: string
        readonly payload: Readonly<Record<string, unknown>>
      }): Promise<unknown>
    }
  }
  /** Submitted wizard values, as the form engine validated them. */
  readonly detail?: { readonly values?: Readonly<Record<string, unknown>> }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Validates project slug, creates the project, and applies preset scaffold options. */
export async function runCreateProject(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.detail?.values ?? {}
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  /** Workspace the wizard was opened in; the project is always created there. */
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const wBase = `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`
  const pid = String(f.newProjectId ?? '').trim()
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
  ctx.stores.ui.setField('createProjOpen', false)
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
  reads: ['session', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'new-project-submit',
  result: 'action-result'
})
