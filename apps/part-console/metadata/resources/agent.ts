/** The agent of the open project: what it was handed and what it has done. */
import { defineResource } from '@migaia/part-host'
import type { IAgentPlace } from '../helpers/agent-handoff.ts'
import { placePath } from '../helpers/request-place.ts'
import { sendRequest } from '../helpers/request-send.ts'

/** Path of the project's agent endpoint `name`. */
function agentPath(place: IAgentPlace, name: 'focus' | 'activity'): string {
  return `${placePath(place.tenant, place.workspace, place.project)}/agent/${name}`
}

/** Reads the assignment of the project's agent and the address it connects to. */
export function fetchAgentFocus(place: IAgentPlace): Promise<unknown> {
  return sendRequest(agentPath(place, 'focus'))
}

/** Hands `address` to the project's agent; without an address the assignment is taken back. */
export function pointProjectAgent(
  input: IAgentPlace & { readonly address?: string; readonly note?: string }
): Promise<unknown> {
  return sendRequest(agentPath(input, 'focus'), {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ address: input.address, note: input.note })
  })
}

/** Reads the calls the project's agent made after cursor `after`. */
export function fetchAgentActivity(
  query: IAgentPlace & { readonly after: number }
): Promise<unknown> {
  return sendRequest(`${agentPath(query, 'activity')}?after=${query.after}`)
}

export default defineResource({
  operations: {
    agentFocus: 'fetchAgentFocus',
    pointAgent: 'pointProjectAgent',
    agentActivity: 'fetchAgentActivity'
  },
  io: {
    agentFocus: { input: 'catalog-scope-query', output: 'agent-focus-result' },
    pointAgent: { input: 'agent-focus-input', output: 'agent-focus-result' },
    agentActivity: { input: 'agent-activity-query', output: 'agent-activity-result' }
  }
})
