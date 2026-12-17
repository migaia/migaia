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
import { monorepoPayload } from '../helpers/scaffold-payload.ts'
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
  /** Root settings the form engine validated, for a monorepo workspace. */
  readonly detail?: { readonly values?: Readonly<Record<string, unknown>> }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Validates the workspace slug and submits `org.createWorkspace`; a monorepo workspace also sends
 * its root settings. Closes the dialog once the service accepts.
 */
export async function runCreateWorkspace(ctx: ICtx): Promise<void> {
  const s = ctx.stores.session.get()
  const f = ctx.stores.forms.get()
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  const tenant = String(routeCoordsFromLocation().tenant || s.activeTenant || '')
  const wsId = String(f.newWorkspaceId ?? '').trim()
  const wsTitle = String(f.newWorkspaceTitle ?? '').trim()
  /** Npm scope of a monorepo workspace: the typed one without its `@`, else the workspace id. */
  const scope =
    String(f.newWorkspaceScope ?? '')
      .trim()
      .replace(/^@+/, '') || wsId
  if (!SLUG_PATTERN.test(wsId)) {
    ctx.stores.ui.setField('dialogSlugError', tConsole(locale, 'workspace.slugInvalid'))
    return
  }
  /** Service answer; `undefined` when refused (shown inside the dialog). */
  const res = await sendInDialog(
    ctx.stores.ui,
    ctx.resources.catalog,
    `/api/t/${encodeURIComponent(tenant)}/cmd/org.createWorkspace`,
    {
      id: wsId,
      title: wsTitle || wsId,
      ...(f.newWorkspaceMonorepo === true
        ? { monorepo: monorepoPayload(ctx.detail?.values ?? {}, ctx.stores.ui.get(), scope) }
        : {})
    },
    locale
  )
  if (res === undefined) return
  ctx.stores.ui.setField('createWsOpen', false)
  ctx.stores.session.setField('activeWorkspace', wsId)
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
  input: 'new-workspace-submit',
  result: 'action-result'
})
