/**
 * Region removal plans of the layout designer: a smaller region count removes the last-created
 * regions, the delete button removes the selected one, and either asks first when a removed region
 * holds page content; once confirmed, that content moves to a remaining region.
 */
import { defineHelper } from '@migaia/part-host'
import {
  changedCells,
  engineOf,
  planRegionCount,
  type ILayoutDesignerAction,
  type ILayoutDesignerRegion
} from '@migaia/part-plugin-studio'
import type { IDesignerCommit, IDesignerCommitInput } from './designer-commit.ts'

/** Removal of region `id`; the others move up into the freed rows. */
function removalAction(
  input: IDesignerCommitInput,
  id: string,
  moveContentTo?: string
): ILayoutDesignerAction {
  /** Engine over the regions as shown. */
  const engine = engineOf(input.columns, input.regions)
  engine.remove(id)
  return {
    type: 'remove',
    ids: [id],
    cells: changedCells(
      input.regions.filter((r) => r.id !== id),
      engine
    ),
    ...(moveContentTo === undefined ? {} : { moveContentTo })
  }
}

/** Plans a typed region count: added regions, removed ones, or a removal to confirm. */
export function countPlan(input: IDesignerCommitInput, count: number | undefined): IDesignerCommit {
  if (count === undefined) return { kind: 'none' }
  /** Planned change. */
  const plan = planRegionCount(input.columns, input.regions, count)
  if (plan.kind === 'add' || plan.kind === 'remove') return { kind: 'write', action: plan.action }
  if (plan.kind === 'confirm') return { kind: 'confirm', removal: { kind: 'count', count } }
  return { kind: 'none' }
}

/** Plans deleting `region`, asking first when it holds page content. */
export function deletePlan(
  input: IDesignerCommitInput,
  region: ILayoutDesignerRegion
): IDesignerCommit {
  return region.hasContent
    ? { kind: 'confirm', removal: { kind: 'delete', id: region.id } }
    : { kind: 'write', action: removalAction(input, region.id) }
}

/** Plans the confirmed removal, moving the page content to a remaining region. */
export function confirmPlan(input: IDesignerCommitInput): IDesignerCommit {
  /** Removal the user confirmed. */
  const removal = input.removal
  if (removal === undefined || removal === null) return { kind: 'none' }
  if (removal.kind === 'count') {
    /** Forced plan that moves the content of removed regions. */
    const plan = planRegionCount(input.columns, input.regions, removal.count, true)
    return plan.kind === 'remove' ? { kind: 'write', action: plan.action } : { kind: 'none' }
  }
  /** Region that receives the content. */
  const target = input.regions.find((r) => r.id !== removal.id)
  return target === undefined
    ? { kind: 'none' }
    : { kind: 'write', action: removalAction(input, removal.id, target.id) }
}

export default defineHelper({})
