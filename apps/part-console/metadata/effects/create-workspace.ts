/** Creates a new workspace in the active organization via `org.createWorkspace`. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import {
  routeCoordsFromLocation,
  succeedAction,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { sendInDialog } from '../helpers/dialog-send.ts'
import { navigateTo, SLUG_PATTERN } from '../helpers/nav.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly stores: {
    readonly session: IMutableStore
    readonly ui: IMutableStore
    readonly forms: IMutableStore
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

/** Validates workspace slug and submits `org.createWorkspace`. */
export async function runCreateWorkspace(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  const wsId = String(f.newWorkspaceId ?? '').trim()
  const wsTitle = String(f.newWorkspaceTitle ?? '').trim()
  if (!SLUG_PATTERN.test(wsId)) {
    ctx.stores.ui.setField('dialogSlugError', tConsole(locale, 'workspace.slugInvalid'))
    return
  }
  /** Service answer; `undefined` when refused (shown inside the dialog). */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `/api/t/${encodeURIComponent(tenant)}/cmd/org.createWorkspace`,
    { id: wsId, title: wsTitle || wsId },
    locale
  )
  if (res === undefined) return
  ctx.stores.session.setField('activeWorkspace', wsId)
  if (ctx.stores.ui.get().projectAfterWorkspace === true) {
    ctx.stores.ui.setField('projectAfterWorkspace', false)
    ctx.stores.ui.setField('newProjectKind', 'app')
    ctx.stores.ui.setField('createProjStep', 1)
    ctx.stores.ui.setField('createProjOpen', true)
  }
  if (tenant !== '') {
    navigateTo(`/t/${encodeURIComponent(tenant)}/w/${encodeURIComponent(wsId)}`, {
      preserveStatus: true
    })
  }
  succeedAction(ctx.stores.session, tConsole(locale, 'workspace.created'))
}

export default defineEffect({
  run: 'runCreateWorkspace',
  reads: ['session', 'forms', 'ui'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
