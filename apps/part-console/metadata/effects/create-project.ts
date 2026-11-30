/**
 * Creates a new project via `org.createProject` and applies its scaffold via
 * `project.applyScaffold`.
 */
import { defineEffect } from '@migaia/part-host'
import {
  failAction,
  parseCustomScripts,
  routeCoordsFromLocation,
  succeedAction,
  writeField,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { SLUG_PATTERN } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: { readonly session: IMutableStore; readonly forms: IMutableStore }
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
  const locale = String(s.locale ?? 'zh')
  const coords = routeCoordsFromLocation()
  const tenant = String(coords.tenant || s.activeTenant || '')
  const workspace = String(coords.workspace || s.activeWorkspace || '')
  const wBase = `/api/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(workspace)}`
  const pid = String(f.newProjectId ?? '').trim()
  if (!SLUG_PATTERN.test(pid)) {
    writeField(ctx.stores.forms, 'projectIdError', tConsole(locale, 'project.errInvalidSlug'))
    failAction(ctx.stores.session, tConsole(locale, 'project.errInvalidSlug'))
    return
  }
  writeField(ctx.stores.forms, 'projectIdError', '')
  const preset = String(f.newProjectPreset ?? '').trim()
  const res = (await ctx.resources.catalog.mutate({
    path: `${wBase}/cmd/org.createProject`,
    payload: {
      id: pid,
      title: String(f.newProjectTitle || pid),
      ...(preset !== '' ? { preset } : {})
    }
  })) as ICatalogErrorEnvelope | undefined
  const err = localizeCatalogError(res, locale)
  if (err !== undefined) {
    failAction(ctx.stores.session, err)
    return
  }
  const projectKind = String(f.newProjectKind || 'app')
  const repository = String(f.newProjectRepoUrl ?? '').trim()
  const customScripts = parseCustomScripts(String(f.newProjectCustomScript ?? ''))
  await ctx.resources.catalog.mutate({
    path: `${wBase}/p/${encodeURIComponent(pid)}/cmd/project.applyScaffold`,
    payload: {
      presetId: preset || 'tianshu-web',
      projectKind,
      themeStrategy: String(f.newProjectThemeMode || 'hybrid'),
      entryCss: String(f.newProjectEntryCss || 'root.css'),
      private: projectKind !== 'lib',
      sideEffects: false,
      ...(repository !== '' ? { repository } : {}),
      ...(Object.keys(customScripts).length > 0 ? { customScripts } : {})
    }
  })
  writeField(ctx.stores.session, 'activeProject', pid)
  succeedAction(ctx.stores.session, tConsole(locale, 'project.created'))
}

export default defineEffect({
  run: 'runCreateProject',
  reads: ['session', 'forms'],
  writes: ['session', 'forms'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
