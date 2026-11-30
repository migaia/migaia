/** Applies an inbound `tianshu:agent-map` HMR payload to `ui` store state. */
import { defineEffect } from '@migaia/part-host'
import type { IProjectEffectContext } from '../.generated/project-types.d.ts'
import type { IAgentActivityItem } from '../stores/ui.ts'

/** Maximum recent agent activity entries retained in the UI panel. */
const MAX_ACTIVITY = 12

/** Inbound HMR payload matching `@migaia/part-host/vite`'s `IAgentMapHmrPayload`. */
type IAgentMapPayload =
  | {
      readonly channel: 'activity'
      readonly type: 'read' | 'edit' | 'check' | 'impact'
      readonly tool: string
      readonly addresses: readonly string[]
      readonly trace?: readonly string[]
      readonly impact?: readonly string[]
      readonly edited?: readonly string[]
      readonly detail?: string
      readonly ts: number
    }
  | {
      readonly channel: 'focus'
      readonly focus: {
        readonly address: string
        readonly addresses: readonly string[]
        readonly note?: string
        readonly ts: number
      } | null
    }

export default defineEffect({
  run: 'graphAgentEvent',
  writes: ['ui'],
  input: 'studio-action',
  result: 'studio-void'
})

/** Updates `agentFocus`, `agentTrail`, `agentPulse`, and `agentActivity` from an HMR payload. */
export async function graphAgentEvent(
  ctx: IProjectEffectContext<'graph-agent-event'>
): Promise<void> {
  const raw = ctx.detail as { readonly payload?: IAgentMapPayload } | undefined
  const payload = raw?.payload
  if (payload === undefined) return
  if (payload.channel === 'focus') {
    const focusIds = payload.focus ? [...payload.focus.addresses] : []
    ctx.stores.ui.update((u) => ({ ...u, agentFocus: focusIds }))
    return
  }
  const trailIds = [
    ...payload.addresses,
    ...(payload.trace ?? []),
    ...(payload.impact ?? [])
  ]
  const pulseIds = payload.edited
    ? [...payload.edited]
    : payload.type === 'edit'
      ? [...payload.addresses]
      : []
  const entry: IAgentActivityItem = {
    type: payload.type,
    tool: payload.tool,
    addresses: payload.addresses,
    detail: payload.detail,
    ts: payload.ts
  }
  ctx.stores.ui.update((u) => ({
    ...u,
    agentTrail: trailIds,
    agentPulse: pulseIds,
    agentActivity: [
      entry,
      ...((u.agentActivity as readonly IAgentActivityItem[] | undefined) ?? [])
    ].slice(0, MAX_ACTIVITY)
  }))
}
