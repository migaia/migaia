/** Advanced section dataset editor projection: the entry to add and the add button state. */
import { defineDerive } from '@migaia/part-host'
import { isDatasetKeyAllowed } from '../helpers/dataset-keys.ts'
import { isProjectReadOnly } from '../helpers/project-access.ts'
import type { IProjectSummary, IState } from '../types.ts'

/** Dataset editor view model. */
export function computeDatasetView(stores: {
  readonly project: {
    readonly projectId: string
    readonly projects: readonly IProjectSummary[]
    readonly state: IState | undefined
  }
  readonly ui: { readonly datasetDraftKey: string; readonly datasetDraftValue: string }
}) {
  /** Typed key without surrounding blanks, as it is added to the node. */
  const datasetDraftName = stores.ui.datasetDraftKey.trim()
  return {
    datasetDraftName,
    datasetDraftValue: stores.ui.datasetDraftValue,
    datasetAddDisabled: isProjectReadOnly(stores.project) || !isDatasetKeyAllowed(datasetDraftName)
  }
}

export default defineDerive({
  reads: [
    'project.projectId',
    'project.projects',
    'project.state',
    'ui.datasetDraftKey',
    'ui.datasetDraftValue'
  ],
  compute: 'computeDatasetView'
})
