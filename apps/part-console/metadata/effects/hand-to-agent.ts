/** Hands `detail.address` and the typed note to the project's agent; no address takes it back. */
import { defineEffect, normalizeUiLocale } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { agentPlace, type IAgentFocus, type IAgentPlace } from '../helpers/agent-handoff.ts'
import { localizeCatalogError, type ICatalogErrorEnvelope } from '../helpers/error-messages.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole } from '../messages/console.ts'

type ICtx = {
  readonly detail?: { readonly address?: string }
  readonly stores: { readonly ui: IMutableStore; readonly session: IMutableStore }
  readonly resources: {
    readonly catalog: {
      pointAgent(
        input: IAgentPlace & { readonly address?: string; readonly note?: string }
      ): Promise<(ICatalogErrorEnvelope & { readonly focus?: IAgentFocus | null }) | undefined>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Sends the assignment; on a refusal the note stays and the reason shows in the panel. */
export async function runHandToAgent(ctx: ICtx): Promise<void> {
  const { ui, session } = ctx.stores
  const place = agentPlace(session)
  if (place === undefined) return
  const address = ctx.detail?.address ?? ''
  const note = String(ui.get().agentNote ?? '').trim()
  ui.setField('agentBusy', true)
  ui.setField('agentError', '')
  const answer = await ctx.resources.catalog.pointAgent({
    ...place,
    ...(address === '' ? {} : { address }),
    ...(address === '' || note === '' ? {} : { note })
  })
  ui.setField('agentBusy', false)
  if (answer?.ok !== true) {
    const locale = normalizeUiLocale(session.get().locale, CONSOLE_DEFAULT_LOCALE)
    ui.setField(
      'agentError',
      localizeCatalogError(answer, locale) ?? tConsole(locale, 'agent.sendFailed')
    )
    return
  }
  ui.setField('agentFocusAddress', answer.focus?.address ?? '')
  ui.setField('agentFocusTs', answer.focus?.ts ?? 0)
  ui.setField('agentNote', '')
  ui.setField('agentActivity', [])
}

export default defineEffect({
  run: 'runHandToAgent',
  reads: ['ui', 'session'],
  writes: ['ui'],
  resources: ['catalog']
})
