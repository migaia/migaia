/** Graph tab agent controls: the agent focus as text and recent agent steps as list rows. */
import { defineDerive } from '@migaia/part-host'
import type { IAgentActivityItem } from '../stores/ui.ts'

/** Agent controls view model. */
export function computeAgentMapView(stores: {
  readonly ui: {
    readonly agentFocus: readonly string[]
    readonly agentActivity: readonly IAgentActivityItem[]
  }
}) {
  const { agentFocus, agentActivity } = stores.ui
  return {
    hasFocus: agentFocus.length > 0,
    focusText: agentFocus.join(', '),
    hasActivity: agentActivity.length > 0,
    activityRows: agentActivity.map((item, index) => ({
      key: `${item.tool}-${item.ts}-${index}`,
      tool: item.tool,
      addresses: item.addresses.join(', ')
    }))
  }
}

export default defineDerive({
  reads: ['ui.agentFocus', 'ui.agentActivity'],
  compute: 'computeAgentMapView'
})
