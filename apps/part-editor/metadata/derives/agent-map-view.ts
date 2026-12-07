/**
 * Graph tab agent controls: the agent focus as text, recent agent steps as list rows, and the
 * hosted project's latest changes with their author and whether undo applies.
 */
import { defineDerive } from '@migaia/part-host'
import type { IAgentActivityItem, IProjectChange } from '../stores/ui.ts'

/** Agent controls view model. */
export function computeAgentMapView(stores: {
  readonly ui: {
    readonly agentFocus: readonly string[]
    readonly agentActivity: readonly IAgentActivityItem[]
    readonly changes: readonly IProjectChange[]
  }
}) {
  const { agentFocus, agentActivity, changes } = stores.ui
  return {
    hasFocus: agentFocus.length > 0,
    focusText: agentFocus.join(', '),
    hasActivity: agentActivity.length > 0,
    activityRows: agentActivity.map((item, index) => ({
      key: `${item.tool}-${item.ts}-${index}`,
      tool: item.tool,
      addresses: item.addresses.join(', ')
    })),
    hasChanges: changes.length > 0,
    changeRows: changes.map((change) => ({
      key: String(change.rev),
      rev: change.rev,
      agent: change.authorKind === 'agent',
      title: `r${change.rev} ${change.actor}`,
      files: [...change.changed, ...change.deleted].join(', '),
      undoable: change.undoable
    }))
  }
}

export default defineDerive({
  reads: ['ui.agentFocus', 'ui.agentActivity', 'ui.changes'],
  compute: 'computeAgentMapView'
})
