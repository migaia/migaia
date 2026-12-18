/** Shared shapes of the hand-over to a project's agent: where the project is and what was read. */
import { defineHelper } from '@migaia/part-host'
import { projectCoords, type IMutableStore } from './action-utils.ts'

/** Coordinates every agent request carries. */
export type IAgentPlace = {
  readonly tenant: string
  readonly workspace: string
  readonly project: string
}

/** Focus the service holds for the project's agent. */
export type IAgentFocus = { readonly address: string; readonly note?: string; readonly ts: number }

/** One call the agent made, as the service's feed numbers it. */
export type IAgentCall = {
  readonly seq: number
  readonly type: 'read' | 'edit' | 'check' | 'impact'
  readonly tool: string
  readonly addresses: readonly string[]
  readonly ts: number
}

/** Place of the open project, or undefined outside a project. */
export function agentPlace(session: IMutableStore): IAgentPlace | undefined {
  const place = projectCoords(session.get())
  return place.tenant === '' || place.workspace === '' || place.project === '' ? undefined : place
}

export default defineHelper({})
