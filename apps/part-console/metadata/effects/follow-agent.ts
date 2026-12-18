/** Adds the calls the agent made since the hand-over to the panel, newest first. */
import { defineEffect } from '@migaia/part-host'
import { type IMutableStore } from '../helpers/action-utils.ts'
import { agentPlace, type IAgentCall, type IAgentPlace } from '../helpers/agent-handoff.ts'

type ICtx = {
  readonly detail?: Readonly<Record<string, unknown>>
  readonly stores: { readonly ui: IMutableStore; readonly session: IMutableStore }
  readonly resources: {
    readonly catalog: {
      agentActivity(
        query: IAgentPlace & { readonly after: number }
      ): Promise<{ readonly cursor?: number; readonly items?: readonly IAgentCall[] } | undefined>
    }
  }
  readonly raise?: (code: string, params?: Readonly<Record<string, unknown>>) => never
  readonly signal?: AbortSignal
}

/** Calls the panel keeps; older ones are in the audit trail. */
const SHOWN_CALLS = 8

/** Reads the feed from the panel's cursor. */
export async function runFollowAgent(ctx: ICtx): Promise<void> {
  const { ui, session } = ctx.stores
  const place = agentPlace(session)
  if (place === undefined) return
  const page = await ctx.resources.catalog.agentActivity({
    ...place,
    after: Number(ui.get().agentCursor ?? 0)
  })
  if (typeof page?.cursor !== 'number') return
  /** State after the answer: a hand-over may have been sent meanwhile. */
  const now = ui.get()
  const fresh = (page.items ?? []).filter((call) => call.ts >= Number(now.agentFocusTs))
  ui.setField('agentCursor', page.cursor)
  if (fresh.length === 0) return
  const held = now.agentActivity as readonly IAgentCall[]
  ui.setField('agentActivity', [...fresh.toReversed(), ...held].slice(0, SHOWN_CALLS))
}

export default defineEffect({
  run: 'runFollowAgent',
  reads: ['ui', 'session'],
  writes: ['ui'],
  resources: ['catalog']
})
