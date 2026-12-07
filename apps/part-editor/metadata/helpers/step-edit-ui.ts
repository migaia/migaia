/**
 * UI state around step edits: the text draft marked committed once its text was written, the open
 * control-flow areas following a moved or removed step, a committed input draft cleared; and the
 * first unit ids of the project, which a new step takes.
 */
import { defineHelper } from '@migaia/part-host'
import type { IUiState } from '../stores/ui.ts'
import type { INodePatch, IState } from '../types.ts'
import type { IStepEdit } from './step-edit-ops.ts'
import { resourceOperations } from './step-resource-ops.ts'
import { remapStepMore, stepOwner } from './step-path.ts'
import { markTextCommitted } from './text-draft.ts'

/**
 * UI state with the draft that text `patch` of node `nodeId` came from marked committed: the step
 * text draft for a step text, the accessibility draft for an aria text, else the prop row draft.
 */
export function markDraftCommitted(
  ui: IUiState,
  nodeId: string,
  patch: INodePatch & { readonly op: 'i18n-text' }
): IUiState {
  if (patch.kind === 'aria') {
    return { ...ui, ariaTextDraft: markTextCommitted(ui.ariaTextDraft, nodeId, patch) }
  }
  if (patch.kind !== 'step') {
    return { ...ui, propTextDraft: markTextCommitted(ui.propTextDraft, nodeId, patch) }
  }
  /** Draft owner of the step. */
  const owner = stepOwner(nodeId, patch.event ?? '', patch.path ?? [])
  return { ...ui, stepTextDraft: markTextCommitted(ui.stepTextDraft, owner, patch) }
}

/**
 * First effect and store ids, first resource operation (`<resource>.<operation>`), and first store
 * with a reducer with its first action, which a new step takes.
 */
export function firstUnitIds(state: IState | undefined) {
  /** First id per unit kind. */
  const ids: {
    effect?: string
    store?: string
    resource?: string
    reducerStore?: string
    reducerAction?: string
  } = {}
  for (const unit of state?.units ?? []) {
    if (unit.kind === 'effect') ids.effect ??= unit.id
    else if (unit.kind === 'store') {
      ids.store ??= unit.id
      if (ids.reducerStore === undefined && typeof unit.config?.reducer === 'string') {
        ids.reducerStore = unit.id
        /** First declared action of the reducer store. */
        const action = Object.keys((unit.config.actions ?? {}) as object)[0]
        if (action !== undefined) ids.reducerAction = action
      }
    } else if (unit.kind === 'resource' && ids.resource === undefined) {
      /** First operation of the resource; a resource step calls an operation. */
      const op = resourceOperations(unit)[0]
      if (op !== undefined) ids.resource = `${unit.id}.${op}`
    }
  }
  return ids
}

/**
 * UI state after step edit `edit` on node `nodeId` wrote `patch`: open control-flow areas follow a
 * moved or removed step, and a committed input draft is cleared.
 */
export function stepEditUi(
  ui: IUiState,
  edit: IStepEdit,
  nodeId: string,
  patch: INodePatch | undefined
) {
  /** Open areas after the edit. */
  let stepMore = ui.stepMore
  if (edit.op === 'step-remove') {
    stepMore = remapStepMore(
      stepMore,
      edit.event,
      edit.path.slice(0, -1),
      Number(edit.path.at(-1)),
      undefined
    )
  } else if (patch?.op === 'event-step-move') {
    stepMore = remapStepMore(stepMore, patch.event, patch.path, patch.from, patch.to)
  }
  /** True when the edit commits the typed input. */
  const committed =
    edit.op === 'step-arg' &&
    edit.draft === true &&
    ui.stepInputDraft.owner === stepOwner(nodeId, edit.event, edit.path) &&
    ui.stepInputDraft.name === edit.name
  return {
    ...ui,
    stepMore,
    stepInputDraft: committed ? { owner: '', name: '', text: '' } : ui.stepInputDraft
  }
}

export default defineHelper({})
