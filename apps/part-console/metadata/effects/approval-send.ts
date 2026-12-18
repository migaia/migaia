/** Sends what the approval dialog is about: a request, an approval or a refusal, with its note. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import {
  projectCoords,
  succeedAction,
  workspaceCommandPath,
  type IMutableStore
} from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { stagedBuildOf } from '../helpers/staged-build.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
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
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Toast after each mode. */
const DONE: Readonly<Record<string, IConsoleMessageKey>> = {
  request: 'policy.requested',
  approve: 'policy.approved',
  reject: 'policy.rejected'
}

/** Sends once while the dialog is open; a refusal stays inside it, success closes it. */
export async function runApprovalSend(ctx: ICtx): Promise<void> {
  /** Dialog state. */
  const ui = ctx.stores.ui.get()
  /** Build the dialog is about. */
  const build = stagedBuildOf(ctx.stores.catalog.get())
  if (ui.approvalBusy === true || build === undefined) return
  /** Session state. */
  const session = ctx.stores.session.get()
  /** UI locale. */
  const locale = normalizeUiLocale(session.locale, CONSOLE_DEFAULT_LOCALE)
  /** Project coordinates. */
  const coords = projectCoords(session)
  /** What the dialog is for. */
  const mode = String(ui.approvalMode ?? 'request')
  ctx.stores.ui.setField('approvalError', '')
  ctx.stores.ui.setField('approvalBusy', true)
  try {
    /** Service answer. */
    const res = (await ctx.resources.catalog.mutate({
      path: workspaceCommandPath(
        coords,
        mode === 'request' ? 'delivery.requestApproval' : 'delivery.decideApproval'
      ),
      payload: {
        project: coords.project,
        env: 'prod',
        buildId: build.id,
        note: String(ui.approvalNote ?? '').trim(),
        ...(mode === 'request' ? {} : { approved: mode === 'approve' })
      }
    })) as ICatalogErrorEnvelope | undefined
    /** Refusal, if any. */
    const err = localizeCatalogError(res, locale)
    if (err !== undefined) {
      ctx.stores.ui.setField('approvalError', err)
      return
    }
    ctx.stores.ui.setField('approvalOpen', false)
    succeedAction(ctx.stores.session, tConsole(locale, DONE[mode] ?? 'policy.requested'))
  } finally {
    ctx.stores.ui.setField('approvalBusy', false)
  }
}

export default defineEffect({
  run: 'runApprovalSend',
  reads: ['session', 'ui', 'catalog'],
  writes: ['session', 'ui'],
  resources: ['catalog'],
  input: 'console-action-input',
  result: 'action-result'
})
