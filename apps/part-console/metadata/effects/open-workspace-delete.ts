/** Opens the delete dialog of one workspace row and counts what the delete takes along. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { routeCoordsFromLocation, type IMutableStore } from '../helpers/action-utils.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { workspaceHoldings, workspaceKeepText } from '../helpers/workspace-rows.ts'

type ICtx = {
  readonly detail?: { readonly value?: string }
  readonly stores: { readonly session: IMutableStore; readonly ui: IMutableStore }
  readonly resources: {
    readonly organization: {
      workspaceContents(a: {
        readonly tenant: string
        readonly workspace: string
      }): Promise<unknown>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/**
 * Remembers the workspace, forgets what an earlier dialog left and opens it at once; the counts
 * follow. An answer that arrives after another workspace's dialog was opened is dropped.
 */
export async function runOpenWorkspaceDelete(ctx: ICtx): Promise<void> {
  /** Workspace id of the row. */
  const id = ctx.detail?.value
  if (!id) return
  const ui = ctx.stores.ui
  ui.setField('workspaceDeleteId', id)
  ui.setField('workspaceDeleteConfirm', '')
  ui.setField('workspaceDeleteConfirmError', '')
  ui.setField('workspaceDeleteError', '')
  ui.setField('workspaceDeleteContents', [])
  ui.setField('workspaceDeleteKeep', '')
  ui.setField('workspaceDeleteOpen', true)
  /** Session state. */
  const s = ctx.stores.session.get()
  /** UI locale. */
  const locale = normalizeUiLocale(s.locale, CONSOLE_DEFAULT_LOCALE)
  /** Counts, or the refusal. */
  const res = (await ctx.resources.organization.workspaceContents({
    tenant: String(routeCoordsFromLocation().tenant || s.activeTenant || ''),
    workspace: id
  })) as (ICatalogErrorEnvelope & { readonly output?: unknown }) | undefined
  if (ui.get().workspaceDeleteId !== id) return
  /** Localized refusal, if any. */
  const refusal = localizeCatalogError(res, locale)
  if (refusal !== undefined) ui.setField('workspaceDeleteError', refusal)
  else {
    ui.setField('workspaceDeleteContents', workspaceHoldings(res?.output, locale))
    ui.setField('workspaceDeleteKeep', workspaceKeepText(res?.output, locale))
  }
}

export default defineEffect({
  run: 'runOpenWorkspaceDelete',
  reads: ['session', 'ui'],
  writes: ['ui'],
  resources: ['organization'],
  input: 'console-action-input',
  result: 'action-result'
})
