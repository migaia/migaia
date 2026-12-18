/** View of the hand-over panel: assignment state in words, recent agent calls, connection command. */
import { defineDerive, normalizeUiLocale } from '@migaia/part-host'
import type { IAgentCall } from '../helpers/agent-handoff.ts'
import { CONSOLE_DEFAULT_LOCALE } from '../helpers/preferences.ts'
import { tConsole, type IConsoleMessageKey } from '../messages/console.ts'

/** Message naming each kind of agent call. */
const CALL_TEXT = {
  read: 'agent.didRead',
  impact: 'agent.didTrace',
  check: 'agent.didCheck',
  edit: 'agent.didEdit'
} as const satisfies Record<IAgentCall['type'], IConsoleMessageKey>

/** Command that connects an agent to `endpoint`; the token stays in an environment variable. */
function connectCommandFor(endpoint: string): string {
  return `claude mcp add --transport http tianshu ${endpoint} --header "Authorization: Bearer $TIANSHU_TOKEN"`
}

/** Computes the panel view. */
export function computeAgentHandoffView(stores: {
  readonly session: Record<string, unknown>
  readonly ui: Record<string, unknown>
}) {
  const { session, ui } = stores
  const locale = normalizeUiLocale(session.locale, CONSOLE_DEFAULT_LOCALE)
  const calls = ui.agentActivity as readonly IAgentCall[]
  const assigned = String(ui.agentFocusAddress ?? '')
  const endpoint = String(ui.agentEndpoint ?? '')
  return {
    isOpen: ui.agentPanelOpen === true,
    isAssigned: assigned !== '',
    assignedAddress: assigned,
    statusText: tConsole(locale, calls.length === 0 ? 'agent.waiting' : 'agent.working'),
    hasActivity: calls.length > 0,
    activityRows: calls.map((call) => ({
      id: String(call.seq),
      action: tConsole(locale, CALL_TEXT[call.type]),
      target: call.addresses[0] ?? call.tool
    })),
    hasEndpoint: endpoint !== '',
    connectCommand: connectCommandFor(endpoint)
  }
}

export default defineDerive({
  reads: ['session', 'ui'],
  compute: 'computeAgentHandoffView'
})
