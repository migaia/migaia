/**
 * How one agent call shows on the graph, shared by the local HMR bridge and the hosted activity
 * feed: the addresses it read or traced become the trail, the ones it edited pulse, and the call
 * joins the recent activity list.
 */
import { defineHelper } from '@migaia/part-host'
import type { IAgentActivityItem, IUiState } from '../stores/ui.ts'

/** Recent agent calls kept in the UI panel. */
const MAX_ACTIVITY = 12

/** One agent call as the dev server relays it or the catalog feed holds it. */
export type IAgentCall = {
  readonly type: 'read' | 'edit' | 'check' | 'impact'
  readonly tool: string
  readonly addresses: readonly string[]
  readonly trace?: readonly string[]
  readonly impact?: readonly string[]
  readonly edited?: readonly string[]
  readonly detail?: string
  readonly ts: number
}

/** `ui` after showing `call`: trail, pulse, and the call at the head of the recent list. */
export function showAgentCall(ui: IUiState, call: IAgentCall): IUiState {
  /** Addresses the call touched. */
  const trail = [...call.addresses, ...(call.trace ?? []), ...(call.impact ?? [])]
  /** Addresses the call changed. */
  const pulse = call.edited ? [...call.edited] : call.type === 'edit' ? [...call.addresses] : []
  /** Entry of the recent list. */
  const entry: IAgentActivityItem = {
    type: call.type,
    tool: call.tool,
    addresses: call.addresses,
    detail: call.detail,
    ts: call.ts
  }
  return {
    ...ui,
    agentTrail: trail,
    agentPulse: pulse,
    agentActivity: [entry, ...ui.agentActivity].slice(0, MAX_ACTIVITY)
  }
}

export default defineHelper({})
