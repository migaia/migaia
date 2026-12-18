/** Opens the hand-over panel with the agent's current assignment and its connection address. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { agentPlace, type IAgentFocus, type IAgentPlace } from '../helpers/agent-handoff.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly ui: IMutableStore; readonly session: IMutableStore }
  readonly resources: {
    readonly catalog: {
      agentFocus(
        place: IAgentPlace
      ): Promise<{ readonly focus?: IAgentFocus | null; readonly endpoint?: string } | undefined>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Opens the panel, then fills in what the service knows. */
export async function runOpenAgentHandoff(ctx: ICtx): Promise<void> {
  const { ui, session } = ctx.stores
  ui.setField('agentPanelOpen', true)
  ui.setField('agentError', '')
  const place = agentPlace(session)
  if (place === undefined) return
  const held = await ctx.resources.catalog.agentFocus(place)
  ui.setField('agentEndpoint', held?.endpoint ?? '')
  ui.setField('agentFocusAddress', held?.focus?.address ?? '')
  ui.setField('agentFocusTs', held?.focus?.ts ?? 0)
}

export default defineEffect({
  run: 'runOpenAgentHandoff',
  reads: ['session'],
  writes: ['ui'],
  resources: ['catalog']
})
