/**
 * Creates a new project via `org.createProject` and applies its scaffold via
 * `project.applyScaffold`.
 */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  failAction,
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { sendInDialog } from '../helpers/dialog-send.ts'
import { localizeCatalogError } from '../helpers/error-messages.ts'
import { navigateTo } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'
import { scaffoldPayload } from '../helpers/scaffold-payload.ts'
import { openWorkspaceMonorepo } from '../helpers/wizard-workspace.ts'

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
  /** Scaffold answer; a refusal leaves the created project without its starter files. */
  const scaffold = (await ctx.resources.catalog.mutate({
    path: `${wBase}/p/${encodeURIComponent(pid)}/cmd/project.applyScaffold`,
    payload: scaffoldPayload(
      f,
      ctx.stores.ui.get(),
      openWorkspaceMonorepo(ctx.stores.catalog.get()) !== undefined
    )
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

export default defineEffect({
  run: 'runCreateProject',
  reads: ['session', 'ui', 'catalog'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'new-project-submit',
  result: 'action-result'
})
