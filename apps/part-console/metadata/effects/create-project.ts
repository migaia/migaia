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

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly forms: IMutableStore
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
  const workspace = String(coords.workspace || s.activeWorkspace || '')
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
      ...(Object.keys(customScripts).length > 0 ? { customScripts } : {})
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

export default defineEffect({
  run: 'runCreateProject',
  reads: ['session', 'forms', 'ui'],
  writes: ['session', 'forms', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
